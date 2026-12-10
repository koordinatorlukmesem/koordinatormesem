import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { buildDataset, trDateLabel } from './buildDataset.js'
import { supabase, adminSupabase, ADMIN_EMAIL, ADMIN_DB_PASS, pinToPassword, teacherEmail } from './supabase.js'
import { VAPID_PUBLIC_KEY, urlBase64ToUint8Array } from './vapid.js'

// ---------------------------------------------------------------------------
// FAZ 2: Admin işlemleri (Excel yükleme, okul adı, öğretmen listesi) Supabase'de.
// Gruplar, kontroller, ack, bildirim takibi hâlâ localStorage (FAZ 3'e).
// Admin UI kimlik doğrulama localStorage'da; Supabase işlemleri adminSupabase ile.
// ---------------------------------------------------------------------------

const DEFAULT_ADMINS = [{ id: 'sa', username: 'admin', password: 'admin123', role: 'super' }]

const ADMIN_KEY    = 'mesem.session.admin'
const ADMINS_KEY   = 'mesem.admins'
const LOGS_KEY     = 'mesem.logs'
const IMPORTS_KEY  = 'mesem.imports'
const groupsKey    = (id) => `mesem.groups.${id}`
const ackKey       = (id) => `mesem.ack.${id}`
const controlsKey  = (id) => `mesem.controls.${id}`
const seenImportKey = (id) => `mesem.seenimport.${id}`
const lostKey       = (id) => `mesem.lost.${id}`       // çırağı kalmayan işletmeler
const bizSnapKey    = (id) => `mesem.bizsnap.${id}`    // işletme adı/dal anlık görüntüsü
const bizAddrKey    = (id) => `mesem.bizaddr.${id}`    // düzenlenmiş adresler (işletme bazlı)
const bizNoteKey    = (id) => `mesem.biznote.${id}`    // koordinatör notları (işletme bazlı)
const bizNameKey    = (id) => `mesem.bizname.${id}`    // düzenlenmiş görünen işletme adı (işletme bazlı)

const AppContext = createContext(null)

const readJSON = (k, fallback) => {
  try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback }
  catch { return fallback }
}

// Supabase satırları → uygulama formatı
const mapStudent = (s) => ({
  id: s.id, no: s.no, name: s.name, sinif: s.sinif, sube: s.sube, dal: s.dal,
  usta: s.usta, tel: s.tel, devamsizlik: s.devamsizlik, iseGiris: s.ise_giris, isNew: s.is_new,
})
const mapBusiness = (b, byBiz) => ({
  id: b.id, teacherId: b.teacher_id, name: b.name, phone: b.phone, address: b.address,
  dal: b.dal, usta: b.usta, isNew: b.is_new, students: (byBiz[b.id] || []).map(mapStudent),
})

// Stabil ID yardımcıları (import'lar arası tutarlı kalır, gruplar bozulmaz)
function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
}
function chunk(arr, size) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

// Cihaz etiketi: "Android • Chrome • PWA" gibi okunur bilgi üretir.
function deviceLabel() {
  const ua = navigator.userAgent || ''
  let os = 'Bilinmeyen'
  if (/Android/i.test(ua)) os = 'Android'
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS'
  else if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS'
  else if (/Linux/i.test(ua)) os = 'Linux'
  let br = 'Tarayıcı'
  if (/Edg\//i.test(ua)) br = 'Edge'
  else if (/OPR\/|Opera/i.test(ua)) br = 'Opera'
  else if (/SamsungBrowser/i.test(ua)) br = 'Samsung'
  else if (/Chrome\//i.test(ua)) br = 'Chrome'
  else if (/Firefox\//i.test(ua)) br = 'Firefox'
  else if (/Safari/i.test(ua)) br = 'Safari'
  let standalone = false
  try {
    standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true
  } catch { /* ignore */ }
  return `${os} • ${br}${standalone ? ' • Uygulama' : ''}`
}

// Supabase varsayılan 1000 satır limitini aşmak için tüm satırları sayfalı çek.
// (Diff için eski işletme/öğrenci ID'lerinin TAMAMI gerekir; eksik liste
//  1000. satırdan sonraki kayıtları yanlışlıkla "yeni" gösterir.)
async function fetchAllRows(client, table, columns) {
  const out = []
  const size = 1000
  for (let from = 0; ; from += size) {
    const { data, error } = await client.from(table).select(columns).range(from, from + size - 1)
    if (error) throw new Error(`${table} okunamadı: ${error.message}`)
    out.push(...(data || []))
    if (!data || data.length < size) break
  }
  return out
}

export function AppProvider({ children }) {
  // --- admin (UI kimlik doğrulama) ---
  const [admins, setAdmins]     = useState(() => readJSON(ADMINS_KEY, DEFAULT_ADMINS))
  const [adminId, setAdminId]   = useState(() => localStorage.getItem(ADMIN_KEY))
  const [logs, setLogs]         = useState(() => readJSON(LOGS_KEY, []))
  const [activityLogs, setActivityLogs] = useState([]) // tüm cihazlar (DB) — süper admin
  const [userSessions, setUserSessions] = useState([]) // kullanım oturumları — süper admin
  const [imports, setImports]   = useState(() => readJSON(IMPORTS_KEY, []))
  const [adminTeachersList, setAdminTeachersList] = useState([])

  // --- öğretmen (Supabase) ---
  const [config, setConfig]         = useState({ school: '', lastImportDate: null, lastImportLabel: '', lastImportFile: '' })
  const [teachersList, setTeachersList] = useState([])
  const [teacherId, setTeacherId]   = useState(null)
  const [businesses, setBusinesses] = useState([])
  const [terminated, setTerminated] = useState([])
  const [authReady, setAuthReady]   = useState(false)

  // --- okul geneli (Profil → Son Yüklenen Liste): tüm işletmeler + okul geneli adresler ---
  const [allBusinesses, setAllBusinesses] = useState([])
  const [allBizAddresses, setAllBizAddresses] = useState({})
  const [allBizNames, setAllBizNames] = useState({})

  // --- öğretmen başına yerel ---
  const [groups, setGroups]     = useState([])
  const [ack, setAck]           = useState([])
  const [controls, setControls] = useState({})
  const [seenImport, setSeenImport] = useState(null)
  const [lostBusinesses, setLostBusinesses] = useState([])
  const [bizAddresses, setBizAddresses] = useState({}) // { bizId: düzenlenmiş adres }
  const [bizNotes, setBizNotes] = useState({})         // { bizId: koordinatör notu }
  const [bizNames, setBizNames] = useState({})         // { bizId: düzenlenmiş görünen ad }

  // bildirim tracker: bu oturumda hangi bildirimler gönderildi
  const notifiedRef = useRef({ importLabel: null, biz: false, stu: false })
  // Realtime/visibility callback'lerinde stale closure olmadan teacherId'ye erişmek için
  const teacherIdRef = useRef(null)
  // Aktif kullanım oturumu (user_sessions satır id'si)
  const sessionRowRef = useRef(null)

  const currentAdmin  = useMemo(() => admins.find((a) => a.id === adminId) || null, [admins, adminId])
  const isAdmin       = !!currentAdmin
  const isSuperAdmin  = currentAdmin?.role === 'super'

  const teacher = useMemo(() => {
    const t = teachersList.find((x) => x.id === teacherId)
    return t
      ? { id: t.id, name: t.name, businessCount: t.business_count, studentCount: t.student_count }
      : null
  }, [teachersList, teacherId])

  // Profil + Ana Sayfa sayaçları: TEK ortak kaynak. O an yüklü listeden hesaplanır,
  // böylece her iki ekran da yeni liste gelince aynı anda güncellenir (teachers
  // tablosundaki sayaca bağlı kalmaz).
  const teacherBusinessCount = businesses.length
  const teacherStudentCount = useMemo(
    () => businesses.reduce((n, b) => n + b.students.length, 0),
    [businesses],
  )

  // Verilen DB admin listesini DEFAULT_ADMINS ile birleştir
  function mergeAdmins(dbAdmins) {
    const out = [...DEFAULT_ADMINS]
    for (const a of dbAdmins || []) {
      if (!out.some((x) => x.id === a.id)) out.push(a)
    }
    return out
  }

  // ---- admin öğretmen listesini + DB admin hesaplarını Supabase'den yükle ----
  async function loadAdminData() {
    const [{ data: tl }, { data: sec }, { data: cfg }] = await Promise.all([
      adminSupabase.from('teachers').select('*'),
      adminSupabase.from('teacher_secrets').select('*'),
      adminSupabase.from('app_config').select('admin_accounts').eq('id', 1).maybeSingle(),
    ])

    // Admin hesaplarını DB'den senkronize et
    if (cfg) {
      const merged = mergeAdmins(cfg.admin_accounts)
      setAdmins(merged)
      localStorage.setItem(ADMINS_KEY, JSON.stringify(merged))
    }

    const pinMap = {}
    for (const s of sec || []) pinMap[s.teacher_id] = s.pin
    setAdminTeachersList(
      (tl || [])
        .map((t) => ({
          ...t,
          businessCount: t.business_count,
          studentCount: t.student_count,
          pin: pinMap[t.id] || '????',
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    )

    // Tüm cihaz giriş/çıkış kayıtlarını + kullanım oturumlarını yükle (süper admin)
    loadActivityLogs()
    loadUserSessions()
  }

  // ---- adminSupabase oturumunu sağla (varsa kullan, yoksa yenile) ----
  async function ensureAdminSession() {
    const { data: { session } } = await adminSupabase.auth.getSession()
    if (session?.user?.app_metadata?.role === 'admin') return true
    const { error } = await adminSupabase.auth.signInWithPassword({
      email: ADMIN_EMAIL, password: ADMIN_DB_PASS,
    })
    return !error
  }

  // Supabase teacher_state'e fire-and-forget yazar.
  // Mevcut tüm durumu + patch'i birlikte gönderir; böylece ilk INSERT'te
  // DB default'ları mevcut groups/ack/controls üzerine yazamaz.
  function syncState(tid, patch) {
    supabase
      .from('teacher_state')
      .upsert(
        { teacher_id: tid, groups, ack, controls, seen_import_date: seenImport, ...patch },
        { onConflict: 'teacher_id' },
      )
      .then(({ error }) => error && console.warn('state sync:', error.message))
  }

  // Yeni kolonlara (biz_addresses / biz_notes) ayrı yazar. Kolon henüz
  // eklenmemişse (business_meta.sql çalıştırılmadıysa) hata yutulur; böylece
  // asıl grup/kontrol senkronizasyonu (syncState) HİÇBİR koşulda bozulmaz.
  function syncExtras(tid, patch) {
    supabase
      .from('teacher_state')
      .upsert(
        { teacher_id: tid, groups, ack, controls, seen_import_date: seenImport, ...patch },
        { onConflict: 'teacher_id' },
      )
      .then(({ error }) => error && console.warn('extra sync:', error.message))
  }

  // ---- öğretmenin işletme/öğrenci/fesih + durum verilerini yükle ----
  async function loadTeacherData(tid) {
    const [biz, stu, term, stateRes] = await Promise.all([
      supabase.from('businesses').select('*').eq('teacher_id', tid),
      supabase.from('students').select('*').eq('teacher_id', tid),
      supabase.from('terminated').select('*').eq('teacher_id', tid),
      supabase.from('teacher_state').select('*').eq('teacher_id', tid).maybeSingle(),
    ])
    const byBiz = {}
    for (const s of stu.data || []) (byBiz[s.business_id] ||= []).push(s)
    const list = (biz.data || []).map((b) => mapBusiness(b, byBiz))
    list.sort((a, b) => a.name.localeCompare(b.name, 'tr'))
    setBusinesses(list)
    setTerminated(
      (term.data || []).map((t) => ({
        teacherId: t.teacher_id, name: t.name, no: t.no, sube: t.sube,
        tel: t.tel, businessName: t.business_name, date: t.date,
      })),
    )

    // DB + localStorage birleştir: boş DB satırı localStorage'ı ezip sıfırlamasın.
    // DB doluysa DB kazanır (başka cihazdan sync); DB boşsa localStorage kazanır.
    const s = stateRes.data
    const dbGroups   = s?.groups   ?? []
    const dbAck      = s?.ack      ?? []
    const dbControls = s?.controls ?? {}
    const localGroups   = readJSON(groupsKey(tid),   [])
    const localAck      = readJSON(ackKey(tid),      [])
    const localControls = readJSON(controlsKey(tid), {})

    const finalGroups   = dbGroups.length > 0                ? dbGroups   : localGroups
    const finalAck      = dbAck.length > 0                   ? dbAck      : localAck
    const finalControls = Object.keys(dbControls).length > 0 ? dbControls : localControls

    setAck(finalAck)
    setControls(finalControls)
    localStorage.setItem(ackKey(tid),      JSON.stringify(finalAck))
    localStorage.setItem(controlsKey(tid), JSON.stringify(finalControls))

    // ---- Çırağı kalmayan işletmeler (yalnız BİR ÖNCEKİ listeye göre) ----
    // snapshot = bu cihazın gördüğü önceki listenin id→{ad,dal} haritası.
    // Yeni liste snapshot'tan farklıysa (import olmuş) bir önceki listeye göre
    // düşen, gruba ekli işletmeleri tespit et: gruptan çıkar + kart listesini
    // SIFIRDAN oluştur (geçmiş birikmez). Liste değişmemişse mevcut kart kalır.
    const currentIds = new Set(list.map((b) => b.id))
    const snap = readJSON(bizSnapKey(tid), {})
    const prevIds = Object.keys(snap)
    const importHappened =
      prevIds.length > 0 &&
      (prevIds.length !== currentIds.size || prevIds.some((id) => !currentIds.has(id)))

    let nextGroups = finalGroups
    if (importHappened) {
      const lost = []
      nextGroups = finalGroups.map((g) => {
        const kept = g.businessIds.filter((bid) => {
          if (currentIds.has(bid)) return true
          if (snap[bid]) lost.push({ id: bid, ...snap[bid] })
          return false
        })
        // Klasörleri (alt-grupları) de düşen işletmelerden arındır (kök üyeliğin alt kümesi).
        const keptSet = new Set(kept)
        let subsChanged = false
        const subs = (g.subgroups || []).map((s) => {
          const sgKept = s.businessIds.filter((bid) => keptSet.has(bid))
          if (sgKept.length === s.businessIds.length) return s
          subsChanged = true
          return { ...s, businessIds: sgKept }
        })
        if (kept.length === g.businessIds.length && !subsChanged) return g
        return { ...g, businessIds: kept, ...(g.subgroups ? { subgroups: subs } : {}) }
      })
      setLostBusinesses(lost)
      localStorage.setItem(lostKey(tid), JSON.stringify(lost))
      if (JSON.stringify(nextGroups) !== JSON.stringify(finalGroups)) {
        supabase
          .from('teacher_state')
          .update({ groups: nextGroups })
          .eq('teacher_id', tid)
          .then(({ error }) => error && console.warn('grup uzlaştırma:', error.message))
      }
    } else {
      setLostBusinesses(readJSON(lostKey(tid), []))
    }

    // Snapshot'ı güncel listeyle yenile (bir sonraki import diff'i için)
    const nextSnap = {}
    for (const b of list) nextSnap[b.id] = { name: b.name, dal: b.dal }
    localStorage.setItem(bizSnapKey(tid), JSON.stringify(nextSnap))

    setGroups(nextGroups)
    localStorage.setItem(groupsKey(tid), JSON.stringify(nextGroups))

    if (s?.seen_import_date) {
      setSeenImport(s.seen_import_date)
      localStorage.setItem(seenImportKey(tid), s.seen_import_date)
    }

    // ---- Koordinatör notu + düzenlenmiş adres (DB ile local'i birleştir) ----
    // Anahtar bazlı birleştirme: DB ve yerel düzenlemeler birbirini ezmesin,
    // aynı anahtarda DB kazansın. İşletme silinse/import değişse bile korunur.
    const dbAddr = s?.biz_addresses ?? {}
    const dbNote = s?.biz_notes ?? {}
    const dbName = s?.biz_names ?? {}
    const finalAddr = { ...readJSON(bizAddrKey(tid), {}), ...dbAddr }
    const finalNote = { ...readJSON(bizNoteKey(tid), {}), ...dbNote }
    const finalName = { ...readJSON(bizNameKey(tid), {}), ...dbName }
    setBizAddresses(finalAddr)
    setBizNotes(finalNote)
    setBizNames(finalName)
    localStorage.setItem(bizAddrKey(tid), JSON.stringify(finalAddr))
    localStorage.setItem(bizNoteKey(tid), JSON.stringify(finalNote))
    localStorage.setItem(bizNameKey(tid), JSON.stringify(finalName))

    // Eski hatalı insert'ten kalan boş DB satırını onar
    if (s && (
      (dbGroups.length === 0 && finalGroups.length > 0) ||
      (dbAck.length === 0 && finalAck.length > 0) ||
      (Object.keys(dbControls).length === 0 && Object.keys(finalControls).length > 0)
    )) {
      supabase
        .from('teacher_state')
        .update({ groups: finalGroups, ack: finalAck, controls: finalControls })
        .eq('teacher_id', tid)
        .then(({ error }) => error && console.warn('state repair:', error.message))
    }
  }

  // ---- okul geneli tüm işletme listesi (Profil → Son Yüklenen Liste) ----
  // RLS artık giriş yapmış her öğretmene TÜM işletme/öğrenci OKUMA izni verir
  // (all_businesses_read.sql). Düzenlenmiş adresler get_biz_addresses RPC ile
  // okul geneli okunur; kişisel notlar paylaşılmaz. Öğrenciler liste için
  // yüklenmez (detayda işletme bazında ayrıca çekilir) — liste hafif kalır.
  async function loadAllRoster() {
    // Supabase varsayılan 1000 satır limitini aşmak için TÜM işletme + öğrencileri
    // sayfalı çek. Öğrencilerden yalnız arama/gösterim için gereken sütunlar
    // (id, business_id, name) çekilir — yük küçük kalsın.
    let biz, stu, addrRes, namesRes
    try {
      [biz, stu, addrRes, namesRes] = await Promise.all([
        fetchAllRows(supabase, 'businesses', '*'),
        fetchAllRows(supabase, 'students', 'id, business_id, name'),
        supabase.rpc('get_biz_addresses'),
        supabase.rpc('get_biz_names'),
      ])
    } catch (e) {
      console.warn('tüm işletme listesi:', e.message)
      return []
    }
    // İşletme bazında öğrenci ad-soyadları (öğrenci adı/soyadıyla arama için)
    const namesByBiz = {}
    for (const s of stu || []) (namesByBiz[s.business_id] ||= []).push(s.name || '')
    const list = (biz || []).map((b) => ({ ...mapBusiness(b, {}), studentNames: namesByBiz[b.id] || [] }))
    list.sort((a, b) => a.name.localeCompare(b.name, 'tr'))
    setAllBusinesses(list)
    // RPC henüz çalıştırılmadıysa (all_businesses_read.sql yoksa) hatayı yut:
    // adresler gösterilmez, Excel adresi gösterilmeye devam eder.
    if (addrRes && !addrRes.error && addrRes.data && typeof addrRes.data === 'object') {
      setAllBizAddresses(addrRes.data)
    }
    // get_biz_names RPC henüz çalıştırılmadıysa (biz_names.sql yoksa) hatayı yut:
    // isim yalnız düzenleyenin cihazında (localStorage) görünür.
    if (namesRes && !namesRes.error && namesRes.data && typeof namesRes.data === 'object') {
      setAllBizNames(namesRes.data)
    }
    return list
  }

  // ---- başlangıç: public veriler + öğretmen oturumu ----
  useEffect(() => {
    let mounted = true
    let lastDataLoad = 0

    ;(async () => {
      const [cfg, tl] = await Promise.all([
        supabase.from('app_config').select('*').eq('id', 1).maybeSingle(),
        supabase.from('teachers').select('*'),
      ])
      if (!mounted) return
      if (cfg.data)
        setConfig({
          school: cfg.data.school,
          lastImportDate: cfg.data.last_import_date,
          lastImportLabel: cfg.data.last_import_label,
          lastImportFile: cfg.data.last_import_file || '',
        })
      if (tl.data) {
        const sorted = [...tl.data].sort((a, b) => a.name.localeCompare(b.name, 'tr'))
        setTeachersList(sorted)
      }
      const { data: { session } } = await supabase.auth.getSession()
      const tid = session?.user?.app_metadata?.teacher_id || null
      if (tid) { setTeacherId(tid); await loadTeacherData(tid); lastDataLoad = Date.now() }
      if (mounted) setAuthReady(true)
    })()

    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      const tid = session?.user?.app_metadata?.teacher_id || null
      setTeacherId(tid)
      if (tid) { loadTeacherData(tid); lastDataLoad = Date.now() }
      else { setBusinesses([]); setTerminated([]) }
    })

    // Supabase Realtime: admin yeni Excel yüklediğinde anlık algıla
    const configChannel = supabase
      .channel('config-import-watch')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'app_config', filter: 'id=eq.1' },
        async (payload) => {
          if (!mounted) return
          const newDate = payload.new?.last_import_date
          const newLabel = payload.new?.last_import_label || ''
          const newFile = payload.new?.last_import_file || ''
          if (!newDate) return
          setConfig((c) =>
            c.lastImportDate === newDate && c.lastImportFile === newFile
              ? c
              : { ...c, lastImportDate: newDate, lastImportLabel: newLabel, lastImportFile: newFile },
          )
          const tid = teacherIdRef.current
          if (tid) {
            notifiedRef.current = { importLabel: null, biz: false, stu: false }
            await loadTeacherData(tid)
            lastDataLoad = Date.now()
          }
        },
      )
      .subscribe()

    // Arka plandan ön plana gelince veriyi yenile (en fazla 30 sn'de bir)
    const onVisible = async () => {
      if (document.visibilityState !== 'visible') return
      const tid = teacherIdRef.current
      if (!tid || Date.now() - lastDataLoad < 30_000) return
      lastDataLoad = Date.now()
      await loadTeacherData(tid)
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
      supabase.removeChannel(configChannel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  // ---- admin oturumu restore: localStorage'da adminId varsa Supabase oturumunu sağla ----
  useEffect(() => {
    if (!adminId) { setAdminTeachersList([]); return }
    ensureAdminSession().then((ok) => { if (ok) loadAdminData() })
  }, [adminId])

  // Admin paneli: öğretmen PIN değişikliklerini Realtime ile anlık yansıt
  useEffect(() => {
    if (!adminId) return
    const ch = adminSupabase
      .channel('admin-secrets-watch')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'teacher_secrets' },
        ({ new: row }) => {
          setAdminTeachersList((prev) =>
            prev.map((t) => (t.id === row.teacher_id ? { ...t, pin: row.pin } : t)),
          )
        },
      )
      .subscribe()
    return () => { adminSupabase.removeChannel(ch) }
  }, [adminId])

  // teacherIdRef'i güncel tut (Realtime/visibility callback'leri stale closure'dan etkilenmesin)
  useEffect(() => { teacherIdRef.current = teacherId }, [teacherId])

  // ---- kullanım oturumu: her açılışta kaydet, süreyi takip et ----
  // Öğretmen oturumu aktifken (uygulama açık) bir user_sessions satırı açılır;
  // periyodik ve sayfa gizlenince last_seen_at güncellenir → süre = last_seen - started.
  useEffect(() => {
    if (!authReady || !teacherId) return
    let active = true
    let intervalId = null
    const name = teachersList.find((t) => t.id === teacherId)?.name || teacherId

    const touch = () => {
      if (!sessionRowRef.current) return
      supabase
        .from('user_sessions')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', sessionRowRef.current)
        .then(({ error }) => error && console.warn('oturum güncelle:', error.message))
    }
    const onVisible = () => { if (document.visibilityState === 'hidden') touch() }

    ;(async () => {
      // Satır id'sini istemcide üret: öğretmenin user_sessions'ta okuma izni yok,
      // bu yüzden .select() ile geri okuyamayız; id'yi biz verip update'te kullanırız.
      const sid = (crypto?.randomUUID?.() ||
        'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0
          return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
        }))
      const { error } = await supabase
        .from('user_sessions')
        .insert({
          id: sid, teacher_id: teacherId, name,
          device: deviceLabel(), user_agent: navigator.userAgent || '',
        })
      if (error) { console.warn('oturum başlat:', error.message); return }
      if (!active) return
      sessionRowRef.current = sid
      intervalId = setInterval(touch, 60_000)
      document.addEventListener('visibilitychange', onVisible)
      window.addEventListener('pagehide', touch)
    })()

    return () => {
      active = false
      if (intervalId) clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', touch)
      touch() // son görülme zamanını kaydet
      sessionRowRef.current = null
    }
  }, [authReady, teacherId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- öğretmen başına yerel veriler ----
  useEffect(() => {
    if (teacherId) {
      setGroups(readJSON(groupsKey(teacherId), []))
      setAck(readJSON(ackKey(teacherId), []))
      setControls(readJSON(controlsKey(teacherId), {}))
      setLostBusinesses(readJSON(lostKey(teacherId), []))
      setBizAddresses(readJSON(bizAddrKey(teacherId), {}))
      setBizNotes(readJSON(bizNoteKey(teacherId), {}))
      setBizNames(readJSON(bizNameKey(teacherId), {}))
    } else {
      setGroups([]); setAck([]); setControls({}); setSeenImport(null); setLostBusinesses([])
      setBizAddresses({}); setBizNotes({}); setBizNames({})
    }
  }, [teacherId])

  // ---- seenImport başlangıç (yanlış bildirim önleme) ----
  useEffect(() => {
    if (!teacherId || !config.lastImportDate) return
    let si = localStorage.getItem(seenImportKey(teacherId))
    if (si === null) {
      // İlk giriş: mevcut import'u görülmüş say (bildirim gösterme)
      si = config.lastImportDate
      localStorage.setItem(seenImportKey(teacherId), si)
      syncState(teacherId, { seen_import_date: si })
    }
    setSeenImport(si)
  }, [teacherId, config.lastImportDate])

  const hasNewImport =
    !!teacherId && !!config.lastImportDate && seenImport !== null &&
    seenImport !== config.lastImportDate
  function markImportSeen() {
    if (!teacherId) return
    const date = config.lastImportDate || ''
    localStorage.setItem(seenImportKey(teacherId), date)
    setSeenImport(date)
    syncState(teacherId, { seen_import_date: date || null })
  }

  // ---- türev listeler ----
  const groupedBusinessIds = useMemo(() => new Set(groups.flatMap((g) => g.businessIds)), [groups])
  const newBusinesses = useMemo(
    () => businesses.filter((b) => b.isNew && !groupedBusinessIds.has(b.id)),
    [businesses, groupedBusinessIds],
  )
  const ungroupedBusinesses = useMemo(
    () => businesses.filter((b) => !groupedBusinessIds.has(b.id)),
    [businesses, groupedBusinessIds],
  )
  const newStudents = useMemo(() => {
    const out = []
    for (const b of businesses) {
      if (b.isNew) continue
      for (const s of b.students)
        if (s.isNew && !ack.includes(s.id)) out.push({ student: s, business: b })
    }
    return out
  }, [businesses, ack])

  // ---- push bildirimleri ----

  // Öğretmen değişince tracker sıfırla
  useEffect(() => {
    notifiedRef.current = { importLabel: null, biz: false, stu: false }
  }, [teacherId])

  // Not: Yerel OS bildirimi (showNotif) kaldırıldı. Bildirim ARTIK YALNIZCA
  // sunucu Web Push'u ile bir kez gönderilir (bkz. api/send-push.js); uygulama
  // açıkken bilgi aşağıdaki türev listeler + Notifications afişiyle gösterilir.
  // Böylece aynı bildirim tekrar tekrar gitmez.

  // Web Push aboneliğini al ve Supabase'e kaydet (arka plan bildirimleri için)
  async function subscribePush(tid) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    if (Notification.permission !== 'granted') return
    try {
      const reg = await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        })
      }
      const subJSON = sub.toJSON()
      await supabase
        .from('push_subscriptions')
        .upsert(
          { teacher_id: tid, endpoint: subJSON.endpoint, subscription: subJSON },
          { onConflict: 'teacher_id,endpoint' },
        )
    } catch (err) {
      console.warn('Push subscription:', err)
    }
  }

  // Yerel bildirim efektleri kaldırıldı: OS bildirimi yalnız sunucu push'u ile
  // (api/send-push.js) bir kez gider; uygulama içi bilgi Notifications afişiyle.

  // ---- persist yardımcıları (localStorage + Supabase) ----
  function persistGroups(next) {
    setGroups(next)
    if (teacherId) {
      localStorage.setItem(groupsKey(teacherId), JSON.stringify(next))
      syncState(teacherId, { groups: next })
    }
  }
  function persistAck(next) {
    setAck(next)
    if (teacherId) {
      localStorage.setItem(ackKey(teacherId), JSON.stringify(next))
      syncState(teacherId, { ack: next })
    }
  }
  function persistControls(next) {
    setControls(next)
    if (teacherId) {
      localStorage.setItem(controlsKey(teacherId), JSON.stringify(next))
      syncState(teacherId, { controls: next })
    }
  }
  function persistAdmins(next)   { setAdmins(next); localStorage.setItem(ADMINS_KEY, JSON.stringify(next)) }

  // İşletme bazlı düzenlenmiş adres (boş verilirse temizlenir)
  function setBusinessAddress(bizId, addr) {
    const next = { ...bizAddresses }
    const v = String(addr || '').trim()
    if (v) next[bizId] = v; else delete next[bizId]
    setBizAddresses(next)
    if (teacherId) {
      localStorage.setItem(bizAddrKey(teacherId), JSON.stringify(next))
      syncExtras(teacherId, { biz_addresses: next })
    }
  }
  // İşletme bazlı koordinatör notu (boş verilirse temizlenir)
  function setBusinessNote(bizId, note) {
    const next = { ...bizNotes }
    const v = String(note || '').trim()
    if (v) next[bizId] = v; else delete next[bizId]
    setBizNotes(next)
    if (teacherId) {
      localStorage.setItem(bizNoteKey(teacherId), JSON.stringify(next))
      syncExtras(teacherId, { biz_notes: next })
    }
  }
  // İşletme bazlı düzenlenmiş görünen ad (boş verilirse temizlenir → liste adı)
  function setBusinessName(bizId, name) {
    const next = { ...bizNames }
    const v = String(name || '').trim()
    if (v) next[bizId] = v; else delete next[bizId]
    setBizNames(next)
    if (teacherId) {
      localStorage.setItem(bizNameKey(teacherId), JSON.stringify(next))
      syncExtras(teacherId, { biz_names: next })
    }
  }
  // client: hangi Supabase oturumuyla yazılacağı (öğretmen → supabase, admin → adminSupabase)
  function addLog(name, role, action, client = supabase) {
    const cur = readJSON(LOGS_KEY, [])
    const next = [{ ts: new Date().toISOString(), name, role, action }, ...cur].slice(0, 300)
    setLogs(next); localStorage.setItem(LOGS_KEY, JSON.stringify(next))
    // DB'ye de yaz: süper admin tüm cihazların giriş/çıkışını görebilsin
    client
      .from('activity_logs')
      .insert({ name, role, action })
      .then(({ error }) => error && console.warn('activity log:', error.message))
  }

  // ---- tüm cihaz giriş/çıkış kayıtlarını DB'den yükle (admin) ----
  async function loadActivityLogs() {
    const { data, error } = await adminSupabase
      .from('activity_logs')
      .select('*')
      .order('ts', { ascending: false })
      .limit(300)
    if (error) { console.warn('activity logs yükleme:', error.message); return }
    setActivityLogs(data || [])
  }

  // ---- kullanım oturumlarını DB'den yükle (admin) ----
  async function loadUserSessions() {
    const { data, error } = await adminSupabase
      .from('user_sessions')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(300)
    if (error) { console.warn('user sessions yükleme:', error.message); return }
    setUserSessions(data || [])
  }

  function toggleControl(businessId) {
    const next = { ...controls }
    if (next[businessId]) delete next[businessId]
    else next[businessId] = new Date().toISOString()
    persistControls(next)
  }
  function resetControls() { persistControls({}) }

  // ---- auth: öğretmen (Supabase) ----
  async function login(id, pin) {
    const { error } = await supabase.auth.signInWithPassword({
      email: teacherEmail(id), password: pinToPassword(pin),
    })
    if (error) return { ok: false, error: 'PIN hatalı.' }
    setTeacherId(id)
    await loadTeacherData(id)
    const t = teachersList.find((x) => x.id === id)
    addLog(t?.name || id, 'Öğretmen', 'Giriş')
    // Form submit bağlamında bildirim izni iste, ardından push aboneliği al
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {})
    }
    await subscribePush(id)
    return { ok: true }
  }
  async function logout() {
    const t = teachersList.find((x) => x.id === teacherId)
    if (t) addLog(t.name, 'Öğretmen', 'Çıkış')
    await supabase.auth.signOut()
    setTeacherId(null); setBusinesses([]); setTerminated([])
  }

  // ---- auth: admin (Supabase DB + localStorage fallback) ----
  async function adminLogin(username, password) {
    const u = String(username).trim()
    const p = String(password)

    // 1. Supabase admin oturumu aç (admin@mesem.app)
    const ok = await ensureAdminSession()
    if (!ok) return { ok: false, error: 'Veritabanı bağlantısı kurulamadı.' }

    // 2. DB'deki admin hesaplarını oku (her cihazda güncel liste)
    const { data: cfg } = await adminSupabase
      .from('app_config').select('admin_accounts').eq('id', 1).maybeSingle()
    const allAdmins = mergeAdmins(cfg?.admin_accounts)

    // 3. Kimlik doğrula
    const a = allAdmins.find((x) => x.username === u && x.password === p)
    if (!a) {
      await adminSupabase.auth.signOut()
      return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' }
    }

    // 4. Oturumu kaydet
    setAdmins(allAdmins)
    localStorage.setItem(ADMINS_KEY, JSON.stringify(allAdmins))
    localStorage.setItem(ADMIN_KEY, a.id)
    setAdminId(a.id)
    addLog(a.username, a.role === 'super' ? 'Süper Admin' : 'Admin', 'Giriş', adminSupabase)
    await loadAdminData()
    return { ok: true }
  }
  async function adminLogout() {
    const a = admins.find((x) => x.id === adminId)
    if (a) addLog(a.username, a.role === 'super' ? 'Süper Admin' : 'Admin', 'Çıkış', adminSupabase)
    await adminSupabase.auth.signOut()
    localStorage.removeItem(ADMIN_KEY)
    setAdminId(null)
    setAdminTeachersList([])
  }
  async function addAdmin(username, password) {
    if (!isSuperAdmin) return { ok: false, error: 'Yetkiniz yok.' }
    const u = String(username).trim()
    if (!u || !String(password).trim()) return { ok: false, error: 'Kullanıcı adı ve şifre gerekli.' }
    if (admins.some((a) => a.username.toLocaleLowerCase('tr') === u.toLocaleLowerCase('tr')))
      return { ok: false, error: 'Bu kullanıcı adı zaten var.' }
    const nextAdmins = [...admins, { id: 'ad' + Date.now(), username: u, password: String(password), role: 'admin' }]
    const dbAdmins = nextAdmins.filter((a) => a.id !== DEFAULT_ADMINS[0].id)
    const { error } = await adminSupabase.from('app_config').update({ admin_accounts: dbAdmins }).eq('id', 1)
    if (error) return { ok: false, error: 'Kaydedilemedi: ' + error.message }
    persistAdmins(nextAdmins)
    return { ok: true }
  }
  async function deleteAdmin(id) {
    if (!isSuperAdmin) return
    const a = admins.find((x) => x.id === id)
    if (!a || a.role === 'super') return
    const nextAdmins = admins.filter((x) => x.id !== id)
    const dbAdmins = nextAdmins.filter((a) => a.id !== DEFAULT_ADMINS[0].id)
    await adminSupabase.from('app_config').update({ admin_accounts: dbAdmins }).eq('id', 1)
    persistAdmins(nextAdmins)
  }

  // ---- selectors ----
  const getBusiness = (id) => businesses.find((b) => b.id === id) || null
  const getAnyBusiness = (id) => allBusinesses.find((b) => b.id === id) || null

  // ---- gruplar ----
  function createGroup(name) {
    const g = { id: 'g' + Date.now(), name: name.trim(), businessIds: [] }
    persistGroups([...groups, g]); return g
  }
  function renameGroup(id, name) {
    persistGroups(groups.map((g) => (g.id === id ? { ...g, name: name.trim() } : g)))
  }
  function deleteGroup(id)  { persistGroups(groups.filter((g) => g.id !== id)) }
  function setGroupBusinesses(id, businessIds) {
    persistGroups(groups.map((g) => (g.id === id ? { ...g, businessIds } : g)))
  }
  function addBusinessToGroup(groupId, businessId) {
    persistGroups(
      groups.map((g) =>
        g.id === groupId && !g.businessIds.includes(businessId)
          ? { ...g, businessIds: [...g.businessIds, businessId] }
          : g,
      ),
    )
  }
  // İşletmeyi gruptan TAMAMEN çıkar: hem kök üyelikten hem de tüm klasörlerden sil.
  function removeBusinessFromGroup(groupId, businessId) {
    persistGroups(
      groups.map((g) =>
        g.id === groupId
          ? {
              ...g,
              businessIds: g.businessIds.filter((bid) => bid !== businessId),
              ...(g.subgroups
                ? {
                    subgroups: g.subgroups.map((s) => ({
                      ...s,
                      businessIds: s.businessIds.filter((bid) => bid !== businessId),
                    })),
                  }
                : {}),
            }
          : g,
      ),
    )
  }

  // ---- klasörler (grup içi alt-gruplar) ----
  // Klasör = { id, name, businessIds }. businessIds, grubun üyeliğinin ALT KÜMESİDİR;
  // işletme hâlâ grubun businessIds'inde kalır (sayaçlar/türev listeler bozulmaz).
  function createSubgroup(groupId, name) {
    const n = String(name || '').trim()
    if (!n) return
    const sg = { id: 's' + Date.now(), name: n, businessIds: [] }
    persistGroups(
      groups.map((g) =>
        g.id === groupId ? { ...g, subgroups: [...(g.subgroups || []), sg] } : g,
      ),
    )
  }
  function renameSubgroup(groupId, subId, name) {
    const n = String(name || '').trim()
    if (!n) return
    persistGroups(
      groups.map((g) =>
        g.id === groupId
          ? { ...g, subgroups: (g.subgroups || []).map((s) => (s.id === subId ? { ...s, name: n } : s)) }
          : g,
      ),
    )
  }
  // Klasör silinince içindeki işletmeler gruptan çıkmaz; köke (klasörsüz) döner.
  function deleteSubgroup(groupId, subId) {
    persistGroups(
      groups.map((g) =>
        g.id === groupId
          ? { ...g, subgroups: (g.subgroups || []).filter((s) => s.id !== subId) }
          : g,
      ),
    )
  }
  // İşletmeyi bir klasöre taşı. subId null/'' → köke (klasörsüz) taşı.
  // Her işletme en fazla tek klasörde bulunur; grup üyeliği değişmez.
  function moveBusinessToSubgroup(groupId, businessId, subId) {
    persistGroups(
      groups.map((g) => {
        if (g.id !== groupId) return g
        const subgroups = (g.subgroups || []).map((s) => ({
          ...s,
          businessIds: s.businessIds.filter((bid) => bid !== businessId),
        }))
        if (subId) {
          const i = subgroups.findIndex((s) => s.id === subId)
          if (i !== -1 && !subgroups[i].businessIds.includes(businessId))
            subgroups[i] = { ...subgroups[i], businessIds: [...subgroups[i].businessIds, businessId] }
        }
        return { ...g, subgroups }
      }),
    )
  }
  function acknowledgeStudent(studentId) {
    if (!ack.includes(studentId)) persistAck([...ack, studentId])
  }

  // ---- PIN değiştir (Supabase Auth + teacher_secrets) ----
  async function changePin(id, oldPin, newPin) {
    if (!/^\d{4,8}$/.test(String(newPin)))
      return { ok: false, error: 'Yeni PIN 4-8 haneli sayı olmalı.' }
    const { error: e1 } = await supabase.auth.signInWithPassword({
      email: teacherEmail(id), password: pinToPassword(oldPin),
    })
    if (e1) return { ok: false, error: 'Mevcut PIN hatalı.' }
    const { error: e2 } = await supabase.auth.updateUser({ password: pinToPassword(newPin) })
    if (e2) return { ok: false, error: e2.message }

    // teacher_secrets'i güncelle (admin paneldeki PIN görünümü için):
    //  1) Doğrudan update — RLS politikası teacher_secrets_own_update; tüm
    //     öğretmenlerin JWT'sinde app_metadata.teacher_id olduğundan çalışır.
    //  2) Yedek: update_teacher_pin RPC (security definer) — satır yoksa upsert
    //     eder ve RLS'i atlar.
    // İkisi de başarısız olursa kullanıcıya gerçek hatayı bildir (sessizce yutma).
    const { error: e3 } = await supabase
      .from('teacher_secrets')
      .update({ pin: String(newPin) })
      .eq('teacher_id', id)
    const { error: e4 } = await supabase.rpc('update_teacher_pin', { new_pin: String(newPin) })
    if (e3 && e4) {
      console.warn('teacher_secrets PIN güncelleme:', e3.message, '|', e4.message)
      return { ok: false, error: 'PIN girişte değişti ama kaydedilemedi: ' + e4.message }
    }
    return { ok: true }
  }

  // ---- admin: okul adı (Supabase) ----
  async function setSchool(name) {
    const trimmed = name.trim()
    await adminSupabase.from('app_config').update({ school: trimmed }).eq('id', 1)
    setConfig((c) => ({ ...c, school: trimmed }))
  }

  // ---- admin: Excel import → Supabase ----
  async function importExcel(file) {
    // 1. Mevcut Supabase verisini "previous" olarak çek (diff için).
    //    1000 satır limitini aşmak için sayfalı çekiyoruz; aksi halde 1000.
    //    satırdan sonraki işletme/öğrenciler diff'te yanlışlıkla "yeni" görünür.
    const [curBizes, curStus] = await Promise.all([
      fetchAllRows(adminSupabase, 'businesses', 'id, teacher_id, name'),
      fetchAllRows(adminSupabase, 'students', 'id, business_id, no, name, sube, tel'),
    ])

    const curStuByBiz = {}
    for (const s of curStus || []) (curStuByBiz[s.business_id] ||= []).push(s)
    const previous = {
      teachers: teachersList.map((t) => ({ id: t.id, name: t.name })),
      businesses: (curBizes || []).map((b) => {
        const t = teachersList.find((x) => x.id === b.teacher_id)
        return {
          teacherName: t?.name || b.teacher_id,
          teacherId: b.teacher_id,
          name: b.name,
          students: (curStuByBiz[b.id] || []).map((s) => ({
            no: s.no, name: s.name, sube: s.sube, tel: s.tel,
          })),
        }
      }),
    }

    // 2. Excel'i parse et
    const buf = await file.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })
    const importDate = new Date().toISOString().slice(0, 10)
    const next = buildDataset(rows, {
      school: config.school,
      importDate,
      previous: previous.businesses.length > 0 ? previous : null,
    })

    // 2.5. Yeni öğretmenleri tespit et ve API ile otomatik hesap aç (PIN: 1234).
    //   Tarayıcı service role kullanamaz; signUp ise proje ayarlarına (signup
    //   kapalı / e-posta onayı) takılır. Bu yüzden /api/create-teacher (service
    //   role) üzerinden güvenilir şekilde oluşturuyoruz.
    const existingNames = new Set(teachersList.map((t) => t.name))
    const newTeacherDefs = next.teachers
      .filter((t) => !existingNames.has(t.name))
      .map((t) => ({ id: slugify(t.name), name: t.name }))

    let newlyCreated = []
    let teacherFailed = []
    if (newTeacherDefs.length > 0) {
      const { data: { session } } = await adminSupabase.auth.getSession()
      const resp = await fetch('/api/create-teacher', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ teachers: newTeacherDefs }),
      })
      const json = await resp.json().catch(() => ({}))
      if (!resp.ok) {
        throw new Error('Yeni öğretmen oluşturulamadı: ' + (json.error || resp.status))
      }
      teacherFailed = json.failed || []
      if (teacherFailed.length) console.warn('Bazı öğretmenler oluşturulamadı:', teacherFailed)
      newlyCreated = (json.created || []).map((t) => ({
        id: t.id, name: t.name, pin: '1234', businessCount: 0, studentCount: 0,
      }))
    }
    if (newlyCreated.length > 0) {
      setTeachersList((prev) => [...prev, ...newlyCreated])
      setAdminTeachersList((prev) =>
        [...prev, ...newlyCreated].sort((a, b) => a.name.localeCompare(b.name, 'tr')),
      )
    }

    // 2.6. Yeni listede artık adı geçmeyen öğretmenleri sil.
    //   teachers silinince businesses/students/terminated/teacher_state/
    //   teacher_secrets FK cascade ile otomatik temizlenir.
    const newNames = new Set(next.teachers.map((t) => t.name))
    const removedTeachers = teachersList.filter((t) => !newNames.has(t.name))
    if (removedTeachers.length > 0) {
      const removedIds = removedTeachers.map((t) => t.id)
      const { error: delTeacherErr } = await adminSupabase
        .from('teachers').delete().in('id', removedIds)
      if (delTeacherErr) {
        console.warn('Öğretmen silme hatası:', delTeacherErr.message)
      } else {
        setTeachersList((prev) => prev.filter((t) => !removedIds.includes(t.id)))
        setAdminTeachersList((prev) => prev.filter((t) => !removedIds.includes(t.id)))
      }
    }

    // İşlevsel kopyaya yeni öğretmenleri dahil et (state async güncellenir)
    const allTeachers = [...teachersList, ...newlyCreated]

    // 3. Stabil ID'li işletme satırları hazırla
    const bizRows = []
    const bizIdMap = {} // "teacherId|bizName" -> stableId
    for (const b of next.businesses) {
      const t = allTeachers.find((x) => x.name === b.teacherName)
      if (!t) continue
      const sid = `${t.id}_${slugify(b.name)}`
      bizIdMap[`${t.id}|${b.name}`] = sid
      bizRows.push({
        id: sid, teacher_id: t.id, name: b.name,
        phone: b.phone || '', address: b.address || '',
        dal: b.dal || '', usta: b.usta || '', is_new: b.isNew || false,
      })
    }

    // 4. Öğrenci satırları hazırla
    const stuRows = []
    for (const b of next.businesses) {
      const t = allTeachers.find((x) => x.name === b.teacherName)
      if (!t) continue
      const bizId = bizIdMap[`${t.id}|${b.name}`]
      if (!bizId) continue
      for (const s of b.students) {
        stuRows.push({
          id: `${bizId}_${slugify(s.no || s.name)}`,
          business_id: bizId, teacher_id: t.id,
          no: s.no || '', name: s.name || '', sinif: s.sinif || '',
          sube: s.sube || '', dal: s.dal || '', usta: s.usta || '',
          tel: s.tel || '', devamsizlik: s.devamsizlik || '',
          ise_giris: s.iseGiris || null, is_new: s.isNew || false,
        })
      }
    }

    // 4b. is_new'i stabil ID karşılaştırmasıyla yeniden hesapla.
    // buildDataset isim eşleşmesine dayanır; öğretmen adında küçük fark (boşluk,
    // büyük/küçük harf, Türkçe kodlama) varsa tüm o öğretmenin işletmeleri
    // yanlışlıkla "yeni" görünür. Stabil ID her koşulda tutarlıdır.
    const prevBizIdSet = new Set((curBizes || []).map((b) => b.id))
    const prevStuIdSet = new Set((curStus || []).map((s) => s.id))
    for (const b of bizRows) b.is_new = !prevBizIdSet.has(b.id)
    for (const s of stuRows) s.is_new = !prevStuIdSet.has(s.id)

    // 5. Fesih satırları hazırla
    const termRows = (next.terminated || [])
      .map((t) => ({
        teacher_id: allTeachers.find((x) => x.name === t.teacherName)?.id || t.teacherId || null,
        name: t.name || '', no: t.no || '', sube: t.sube || '',
        tel: t.tel || '', business_name: t.businessName || '', date: t.date || importDate,
      }))
      .filter((r) => r.teacher_id)

    // 6. Eski veriyi sil (businesses cascade → students; terminated ayrı)
    const [{ error: delBizErr }, { error: delTermErr }] = await Promise.all([
      adminSupabase.from('businesses').delete().not('id', 'is', null),
      adminSupabase.from('terminated').delete().not('id', 'is', null),
    ])
    if (delBizErr) throw new Error('İşletmeler silinemedi: ' + delBizErr.message)
    if (delTermErr) console.warn('Fesih silme hatası:', delTermErr.message)

    // 7. Yeni işletmeleri toplu ekle (chunk: 400)
    for (const ch of chunk(bizRows, 400)) {
      const { error } = await adminSupabase.from('businesses').insert(ch)
      if (error) throw new Error('İşletme yazılamadı: ' + error.message)
    }

    // 8. Yeni öğrencileri toplu ekle (chunk: 400)
    for (const ch of chunk(stuRows, 400)) {
      const { error } = await adminSupabase.from('students').insert(ch)
      if (error) throw new Error('Öğrenci yazılamadı: ' + error.message)
    }

    // 9. Fesihleri ekle
    if (termRows.length > 0) {
      const { error } = await adminSupabase.from('terminated').insert(termRows)
      if (error) console.warn('Fesih yazma hatası:', error.message)
    }

    // 10. Öğretmen sayılarını toplu güncelle
    const teacherUpserts = next.teachers
      .map((t) => {
        const tr = allTeachers.find((x) => x.name === t.name)
        return tr
          ? { id: tr.id, name: tr.name, business_count: t.businessCount, student_count: t.studentCount }
          : null
      })
      .filter(Boolean)
    if (teacherUpserts.length > 0) {
      await adminSupabase.from('teachers').upsert(teacherUpserts, { onConflict: 'id' })
      setTeachersList((prev) =>
        prev.map((t) => {
          const u = teacherUpserts.find((x) => x.id === t.id)
          return u ? { ...t, business_count: u.business_count, student_count: u.student_count } : t
        }),
      )
    }

    // 11. app_config güncelle
    const label = trDateLabel(importDate)
    await adminSupabase.from('app_config').update({
      last_import_date: importDate,
      last_import_label: label,
    }).eq('id', 1)
    // Dosya adını ayrı yaz: kolon henüz eklenmemişse (last_import_file.sql
    // çalıştırılmadıysa) import bozulmasın, hatayı yut.
    adminSupabase.from('app_config').update({ last_import_file: file.name }).eq('id', 1)
      .then(({ error }) => error && console.warn('last_import_file:', error.message))
    setConfig((c) => ({ ...c, lastImportDate: importDate, lastImportLabel: label, lastImportFile: file.name }))

    // 11b. Sadece gerçekten yeni öğesi olan öğretmenleri push listesine al
    const teacherStats = {}
    for (const b of bizRows) {
      if (!b.is_new) continue
      if (!teacherStats[b.teacher_id]) teacherStats[b.teacher_id] = { newBiz: 0, newStu: 0 }
      teacherStats[b.teacher_id].newBiz++
    }
    for (const s of stuRows) {
      if (!s.is_new) continue
      if (!teacherStats[s.teacher_id]) teacherStats[s.teacher_id] = { newBiz: 0, newStu: 0 }
      teacherStats[s.teacher_id].newStu++
    }
    // Her Excel yüklemesinde tüm abonelere "güncellendi" bildirimi gider;
    // teacherStats yalnız yeni öğesi olan öğretmenleri içerir (ek bildirimler için).
    adminSupabase.auth.getSession().then(({ data: { session } }) => {
      if (!session?.access_token) return
      fetch('/api/send-push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ importLabel: label, fileName: file.name, teacherStats }),
      }).catch((err) => console.warn('Push invoke:', err))
    })

    // 12. Import geçmişini localStorage'a yaz
    const nextImports = [{ name: file.name, date: importDate, ts: Date.now() }, ...imports].slice(0, 50)
    setImports(nextImports)
    localStorage.setItem(IMPORTS_KEY, JSON.stringify(nextImports))

    // 13. Giriş yapmış öğretmenin verilerini yenile
    if (teacherId) await loadTeacherData(teacherId)

    return {
      teachers: next.teachers.length,
      businesses: bizRows.length,
      students: stuRows.length,
      newBiz:  bizRows.filter((b) => b.is_new).length,
      newStu:  stuRows.filter((s) => s.is_new).length,
      terminated: termRows.length,
      newTeacherDetected: newTeacherDefs.length,
      newTeacherCreated: newlyCreated.length,
      newTeacherFailed: teacherFailed,
    }
  }

  const value = {
    authReady,
    school: config.school,
    lastImportLabel: config.lastImportLabel,
    lastImportFile: config.lastImportFile,
    teachers: teachersList,
    teacher,
    businesses,
    teacherBusinessCount,
    teacherStudentCount,
    terminated,
    allBusinesses,
    allBizAddresses,
    loadAllRoster,
    getAnyBusiness,
    groups,
    newBusinesses,
    ungroupedBusinesses,
    newStudents,
    lostBusinesses,
    bizAddresses,
    bizNotes,
    bizNames,
    allBizNames,
    setBusinessAddress,
    setBusinessNote,
    setBusinessName,
    hasNewImport,
    markImportSeen,
    controls,
    toggleControl,
    resetControls,
    isAdmin,
    isSuperAdmin,
    currentAdmin,
    admins,
    logs,
    activityLogs,
    userSessions,
    imports,
    adminTeachersList,
    login,
    logout,
    adminLogin,
    adminLogout,
    addAdmin,
    deleteAdmin,
    getBusiness,
    createGroup,
    renameGroup,
    deleteGroup,
    setGroupBusinesses,
    addBusinessToGroup,
    removeBusinessFromGroup,
    createSubgroup,
    renameSubgroup,
    deleteSubgroup,
    moveBusinessToSubgroup,
    acknowledgeStudent,
    changePin,
    setSchool,
    importExcel,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
