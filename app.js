(() => {
  'use strict';

  const DB_NAME = 'ezchord-v1';
  const DB_VERSION = 1;
  const STORE_SONGS = 'songs';
  const STORE_META = 'meta';
  const STORE_TRANSITIONS = 'transitions';

  const state = {
    db: null,
    songs: [],
    currentSongId: null,
    editingSongId: null,
    pendingImageData: null,
    zoom: 1,
    performanceMode: true,
    selectedDirectory: null,
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    drawerBtn: $('drawerBtn'), closeDrawerBtn: $('closeDrawerBtn'), drawer: $('drawer'), backdrop: $('backdrop'),
    addBtn: $('addBtn'), emptyAddBtn: $('emptyAddBtn'), songDialog: $('songDialog'), songForm: $('songForm'),
    closeDialogBtn: $('closeDialogBtn'), cancelBtn: $('cancelBtn'), dialogTitle: $('dialogTitle'), deleteSongBtn: $('deleteSongBtn'),
    imageInput: $('imageInput'), previewImage: $('previewImage'), imagePlaceholder: $('imagePlaceholder'),
    titleInput: $('titleInput'), artistInput: $('artistInput'), keyInput: $('keyInput'), singerInput: $('singerInput'), tagsInput: $('tagsInput'), notesInput: $('notesInput'),
    emptyState: $('emptyState'), viewer: $('viewer'), chordImage: $('chordImage'), imageStage: $('imageStage'), songSubtitle: $('songSubtitle'),
    editSongBtn: $('editSongBtn'), gestureHint: $('gestureHint'),
    nextSongs: $('nextSongs'), searchInput: $('searchInput'), clearSearchBtn: $('clearSearchBtn'), parsedTerms: $('parsedTerms'), searchResults: $('searchResults'),
    libraryBtn: $('libraryBtn'), performanceBtn: $('performanceBtn'), exportBtn: $('exportBtn'), importInput: $('importInput'), folderBtn: $('folderBtn'), toast: $('toast')
  };

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SONGS)) db.createObjectStore(STORE_SONGS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(STORE_TRANSITIONS)) db.createObjectStore(STORE_TRANSITIONS, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function tx(store, mode = 'readonly') { return state.db.transaction(store, mode).objectStore(store); }
  function getAll(store) { return new Promise((res, rej) => { const r = tx(store).getAll(); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
  function put(store, value) { return new Promise((res, rej) => { const r = tx(store,'readwrite').put(value); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
  function del(store, key) { return new Promise((res, rej) => { const r = tx(store,'readwrite').delete(key); r.onsuccess=()=>res(); r.onerror=()=>rej(r.error); }); }

  const uid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const norm = (s='') => s.toString().trim().toLowerCase().replace(/^#+/, '');
  const splitTerms = (s='') => [...new Set(s.split(/[\s,，]+/).map(norm).filter(Boolean))];
  const songTokens = (song) => new Set([
    norm(song.title), norm(song.artist), norm(song.key), norm(song.singer),
    ...splitTerms(song.tags || ''),
    song.key ? norm(`คีย์${song.key}`) : ''
  ].filter(Boolean));

  function toast(msg) {
    els.toast.textContent = msg; els.toast.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(() => els.toast.classList.add('hidden'), 2200);
  }

  function openDrawer() { els.drawer.classList.add('open'); els.drawer.setAttribute('aria-hidden','false'); els.backdrop.classList.remove('hidden'); setTimeout(()=>els.searchInput.focus(),150); renderSearch(); }
  function closeDrawer() { els.drawer.classList.remove('open'); els.drawer.setAttribute('aria-hidden','true'); els.backdrop.classList.add('hidden'); }

  function openSongDialog(song = null) {
    state.editingSongId = song?.id || null;
    state.pendingImageData = song?.imageData || null;
    els.dialogTitle.textContent = song ? 'แก้ไขเพลง' : 'เพิ่มเพลง';
    els.deleteSongBtn.classList.toggle('hidden', !song);
    els.titleInput.value = song?.title || '';
    els.artistInput.value = song?.artist || '';
    els.keyInput.value = song?.key || '';
    els.singerInput.value = song?.singer || '';
    els.tagsInput.value = song?.tags || '';
    els.notesInput.value = song?.notes || '';
    if (state.pendingImageData) {
      els.previewImage.src = state.pendingImageData;
      els.previewImage.classList.remove('hidden'); els.imagePlaceholder.classList.add('hidden');
    } else {
      els.previewImage.src = '';
      els.previewImage.classList.add('hidden'); els.imagePlaceholder.classList.remove('hidden');
    }
    els.songDialog.showModal();
  }
  function closeSongDialog() { els.songDialog.close(); state.editingSongId = null; state.pendingImageData = null; els.songForm.reset(); }

  async function fileToDataURL(file) {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload=()=>resolve(r.result); r.onerror=()=>reject(r.error); r.readAsDataURL(file); });
  }

  async function saveSong(e) {
    e.preventDefault();
    if (!els.titleInput.value.trim()) return toast('กรุณาใส่ชื่อเพลง');
    if (!state.pendingImageData) return toast('กรุณาเลือกรูปคอร์ด');
    const old = state.songs.find(s=>s.id===state.editingSongId);
    const song = {
      id: old?.id || uid(),
      title: els.titleInput.value.trim(), artist: els.artistInput.value.trim(), key: els.keyInput.value.trim(), singer: els.singerInput.value.trim(),
      tags: splitTerms(els.tagsInput.value).join(' '), notes: els.notesInput.value.trim(), imageData: state.pendingImageData,
      createdAt: old?.createdAt || Date.now(), updatedAt: Date.now(), openCount: old?.openCount || 0
    };
    await put(STORE_SONGS, song);
    await reloadSongs();
    closeSongDialog();
    await selectSong(song.id, false);
    toast(old ? 'อัปเดตเพลงแล้ว' : 'เพิ่มเพลงแล้ว');
  }

  async function deleteSong() {
    if (!state.editingSongId || !confirm('ลบเพลงนี้ออกจากคลังหรือไม่?')) return;
    await del(STORE_SONGS, state.editingSongId);
    const transitionRows = await getAll(STORE_TRANSITIONS);
    for (const row of transitionRows) if (row.from===state.editingSongId || row.to===state.editingSongId) await del(STORE_TRANSITIONS,row.id);
    if (state.currentSongId===state.editingSongId) state.currentSongId=null;
    await reloadSongs(); closeSongDialog(); renderCurrent(); toast('ลบเพลงแล้ว');
  }

  async function recordTransition(from, to) {
    if (!state.performanceMode || !from || !to || from===to) return;
    const id = `${from}__${to}`;
    const rows = await getAll(STORE_TRANSITIONS);
    const old = rows.find(r=>r.id===id);
    await put(STORE_TRANSITIONS, { id, from, to, count:(old?.count||0)+1, updatedAt:Date.now() });
  }

  async function selectSong(id, countTransition = true) {
    const previous = state.currentSongId;
    if (countTransition) await recordTransition(previous, id);
    state.currentSongId = id;
    const song = state.songs.find(s=>s.id===id);
    if (song) { song.openCount=(song.openCount||0)+1; await put(STORE_SONGS,song); }
    renderCurrent(); await renderNextSongs(); closeDrawer();
  }

  function renderCurrent() {
    const song = state.songs.find(s=>s.id===state.currentSongId);
    if (!song) {
      els.emptyState.classList.remove('hidden'); els.viewer.classList.add('hidden'); els.songSubtitle.textContent='คลังคอร์ดออฟไลน์';
      return;
    }
    els.emptyState.classList.add('hidden'); els.viewer.classList.remove('hidden');
    els.chordImage.src = song.imageData; els.songSubtitle.textContent = [song.title, song.artist, song.key && `คีย์ ${song.key}`].filter(Boolean).join(' • ');
    setZoom(1, false);
    requestAnimationFrame(() => { els.imageStage.scrollTop = 0; els.imageStage.scrollLeft = 0; });
  }

  function setZoom(z, preserveFocus = true, focusX = null, focusY = null) {
    const stage = els.imageStage;
    const oldZoom = state.zoom || 1;
    const nextZoom = Math.max(1, Math.min(4, z));
    if (Math.abs(nextZoom - oldZoom) < 0.001) return;

    const rect = stage.getBoundingClientRect();
    const localX = focusX == null ? rect.width / 2 : focusX - rect.left;
    const localY = focusY == null ? rect.height / 2 : focusY - rect.top;
    const contentX = stage.scrollLeft + localX;
    const contentY = stage.scrollTop + localY;
    const ratio = nextZoom / oldZoom;

    state.zoom = nextZoom;
    els.chordImage.style.width = `${nextZoom * 100}%`;

    requestAnimationFrame(() => {
      if (preserveFocus) {
        stage.scrollLeft = Math.max(0, contentX * ratio - localX);
        stage.scrollTop = Math.max(0, contentY * ratio - localY);
      } else {
        stage.scrollLeft = 0;
        stage.scrollTop = 0;
      }
    });
  }

  function bindImageGestures() {
    const stage = els.imageStage;
    let mode = 'none';
    let lastX = 0, lastY = 0;
    let pinchStartDistance = 0;
    let pinchStartZoom = 1;
    let lastTapAt = 0;

    const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const midpoint = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    const fadeHint = () => {
      if (!els.gestureHint) return;
      clearTimeout(fadeHint.t);
      fadeHint.t = setTimeout(() => els.gestureHint.classList.add('fade'), 1800);
    };

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        mode = 'pinch';
        pinchStartDistance = distance(e.touches[0], e.touches[1]);
        pinchStartZoom = state.zoom;
        stage.classList.add('dragging');
        fadeHint();
        return;
      }
      if (e.touches.length === 1) {
        e.preventDefault();
        mode = 'pan';
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
        stage.classList.add('dragging');
      }
    }, { passive: false });

    stage.addEventListener('touchmove', (e) => {
      if (mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        const scale = distance(e.touches[0], e.touches[1]) / Math.max(1, pinchStartDistance);
        const mid = midpoint(e.touches[0], e.touches[1]);
        setZoom(pinchStartZoom * scale, true, mid.x, mid.y);
        return;
      }
      if (mode === 'pan' && e.touches.length === 1) {
        e.preventDefault();
        const x = e.touches[0].clientX;
        const y = e.touches[0].clientY;
        stage.scrollLeft -= x - lastX;
        stage.scrollTop -= y - lastY;
        lastX = x; lastY = y;
      }
    }, { passive: false });

    stage.addEventListener('touchend', (e) => {
      if (e.touches.length === 0) {
        mode = 'none';
        stage.classList.remove('dragging');
      } else if (e.touches.length === 1) {
        mode = 'pan';
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
      }
    }, { passive: false });

    stage.addEventListener('touchcancel', () => { mode = 'none'; stage.classList.remove('dragging'); });

    stage.addEventListener('click', () => {
      const now = Date.now();
      if (now - lastTapAt < 320) setZoom(1, false);
      lastTapAt = now;
    });

    stage.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom(state.zoom * (e.deltaY < 0 ? 1.1 : 0.9), true, e.clientX, e.clientY);
      fadeHint();
    }, { passive: false });
  }

  async function renderNextSongs() {
    const current = state.songs.find(s=>s.id===state.currentSongId);
    if (!current) { els.nextSongs.innerHTML='<span class="muted-chip">เลือกเพลงเพื่อดูคำแนะนำ</span>'; return; }
    const transitions = await getAll(STORE_TRANSITIONS);
    const transitionMap = new Map(transitions.filter(t=>t.from===current.id).map(t=>[t.to,t.count]));
    const currentTokens = songTokens(current);
    const ranked = state.songs.filter(s=>s.id!==current.id).map(s=>{
      const matches=[...songTokens(s)].filter(t=>currentTokens.has(t)).length;
      return { song:s, transitionCount:transitionMap.get(s.id)||0, matches };
    }).sort((a,b)=> b.transitionCount-a.transitionCount || b.matches-a.matches || (b.song.openCount||0)-(a.song.openCount||0) || a.song.title.localeCompare(b.song.title,'th'));
    els.nextSongs.innerHTML = ranked.length ? ranked.map(({song,transitionCount})=>`<button class="song-chip" data-song-id="${song.id}" title="${transitionCount?`เคยเล่นต่อ ${transitionCount} ครั้ง`:''}">${escapeHtml(song.title)}</button>`).join('') : '<span class="muted-chip">ยังไม่มีเพลงอื่นในคลัง</span>';
  }

  function escapeHtml(s='') { return s.replace(/[&<>'"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }

  function renderSearch(showAll=false) {
    const terms = showAll ? [] : splitTerms(els.searchInput.value);
    els.parsedTerms.innerHTML = terms.map(t=>`<span class="term-chip">#${escapeHtml(t)}</span>`).join('');
    if (!state.songs.length) { els.searchResults.innerHTML='<p class="muted-chip">ยังไม่มีเพลงในคลัง</p>'; return; }
    if (!terms.length) {
      const sorted=[...state.songs].sort((a,b)=>a.title.localeCompare(b.title,'th'));
      els.searchResults.innerHTML = groupHtml('เพลงทั้งหมด', sorted, null);
      return;
    }
    const buckets = new Map();
    for (const song of state.songs) {
      const searchable=[song.title,song.artist,song.key,song.singer,song.tags, song.key&&`คีย์${song.key}`].map(norm).join(' ');
      const count=terms.filter(t=>searchable.includes(t)).length;
      if (count>0) { if(!buckets.has(count)) buckets.set(count,[]); buckets.get(count).push(song); }
    }
    const counts=[...buckets.keys()].sort((a,b)=>b-a);
    if (!counts.length) { els.searchResults.innerHTML='<p class="muted-chip">ไม่พบเพลงที่ตรงกับคำค้น</p>'; return; }
    els.searchResults.innerHTML = counts.map(count=>{
      const label = count===terms.length ? `ตรงทั้งหมด · ${count}#` : `ตรง ${count}#`;
      return groupHtml(label,buckets.get(count),count);
    }).join('');
  }

  function groupHtml(label,songs,count) {
    const sorted=[...songs].sort((a,b)=>(b.openCount||0)-(a.openCount||0)||a.title.localeCompare(b.title,'th'));
    return `<section class="result-group"><h3>${escapeHtml(label)}</h3><div class="result-row">${sorted.map(s=>`<button class="result-card" data-song-id="${s.id}"><strong>${escapeHtml(s.title)}</strong><small>${escapeHtml([s.artist,s.key&&`คีย์ ${s.key}`,s.singer].filter(Boolean).join(' • ')||'ไม่มีรายละเอียด')}</small></button>`).join('')}</div></section>`;
  }

  async function reloadSongs() { state.songs = await getAll(STORE_SONGS); renderSearch(); await renderNextSongs(); }

  async function exportLibrary() {
    const transitions=await getAll(STORE_TRANSITIONS);
    const payload={ format:'EZChord', version:1, exportedAt:new Date().toISOString(), songs:state.songs, transitions };
    const blob=new Blob([JSON.stringify(payload)],{type:'application/json'});
    const filename=`EZChord_Backup_${new Date().toISOString().slice(0,10)}.ezchord`;
    if (state.selectedDirectory && state.selectedDirectory.getFileHandle) {
      try { const h=await state.selectedDirectory.getFileHandle(filename,{create:true}); const w=await h.createWritable(); await w.write(blob); await w.close(); toast('บันทึกลงโฟลเดอร์แล้ว'); return; } catch(e) { console.warn(e); }
    }
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); toast('ส่งออกคลังแล้ว');
  }

  async function importLibrary(file) {
    try {
      const data=JSON.parse(await file.text());
      if (data.format!=='EZChord' || !Array.isArray(data.songs)) throw new Error('invalid');
      let added=0, updated=0;
      for (const incoming of data.songs) {
        const existing=state.songs.find(s=>norm(s.title)===norm(incoming.title)&&norm(s.artist)===norm(incoming.artist));
        if (!existing) { incoming.id=incoming.id||uid(); await put(STORE_SONGS,incoming); added++; }
        else if (confirm(`พบเพลงซ้ำ: ${incoming.title}\nกด OK เพื่ออัปเดต / Cancel เพื่อข้าม`)) { await put(STORE_SONGS,{...incoming,id:existing.id,createdAt:existing.createdAt}); updated++; }
      }
      for (const tr of (data.transitions||[])) {
        const rows=await getAll(STORE_TRANSITIONS); const old=rows.find(r=>r.id===tr.id);
        await put(STORE_TRANSITIONS,{...tr,count:(old?.count||0)+(tr.count||0)});
      }
      await reloadSongs(); toast(`นำเข้าแล้ว: ใหม่ ${added} อัปเดต ${updated}`);
    } catch(e) { toast('ไฟล์นี้ไม่ใช่คลัง EZChord ที่ถูกต้อง'); }
  }

  async function chooseFolder() {
    if (!window.showDirectoryPicker) return toast('อุปกรณ์นี้ยังไม่รองรับการเลือกโฟลเดอร์โดยตรง ใช้ “ส่งออกคลัง” แทน');
    try {
      state.selectedDirectory=await window.showDirectoryPicker({mode:'readwrite'});
      const sub=await state.selectedDirectory.getDirectoryHandle('EZChord',{create:true});
      state.selectedDirectory=sub;
      toast('สร้าง/เลือกโฟลเดอร์ EZChord แล้ว');
    } catch(e) { if(e.name!=='AbortError') toast('ไม่สามารถเลือกโฟลเดอร์ได้'); }
  }

  async function seedDemoIfEmpty() {
    const seeded = await getAll(STORE_META);
    if (seeded.some(x=>x.key==='seeded')) return;
    try {
      const res=await fetch('assets/demo/sample-chord.png');
      const blob=await res.blob();
      const imageData=await fileToDataURL(blob);
      const demo={id:uid(),title:'ตัวอย่างคอร์ด',artist:'',key:'F',singer:'',tags:'เพลงรัก เพลงช้า คีย์F ตัวอย่าง',notes:'สร้างจากรูปตัวอย่างที่แนบมา',imageData,createdAt:Date.now(),updatedAt:Date.now(),openCount:0};
      await put(STORE_SONGS,demo); await put(STORE_META,{key:'seeded',value:true});
    } catch(e) { console.warn('Demo seed skipped',e); }
  }

  function bindEvents() {
    els.drawerBtn.onclick=openDrawer; els.closeDrawerBtn.onclick=closeDrawer; els.backdrop.onclick=closeDrawer;
    els.addBtn.onclick=()=>openSongDialog(); els.emptyAddBtn.onclick=()=>openSongDialog();
    els.closeDialogBtn.onclick=closeSongDialog; els.cancelBtn.onclick=closeSongDialog; els.songForm.onsubmit=saveSong; els.deleteSongBtn.onclick=deleteSong;
    els.imageInput.onchange=async()=>{ const f=els.imageInput.files?.[0]; if(!f)return; state.pendingImageData=await fileToDataURL(f); els.previewImage.src=state.pendingImageData; els.previewImage.classList.remove('hidden'); els.imagePlaceholder.classList.add('hidden'); };
    els.editSongBtn.onclick=()=>{const s=state.songs.find(x=>x.id===state.currentSongId); if(s)openSongDialog(s);};
    els.searchInput.oninput=()=>renderSearch(); els.clearSearchBtn.onclick=()=>{els.searchInput.value='';renderSearch();}; els.libraryBtn.onclick=()=>{els.searchInput.value='';renderSearch(true);};
    els.performanceBtn.onclick=()=>{state.performanceMode=!state.performanceMode; els.performanceBtn.classList.toggle('active',state.performanceMode); els.performanceBtn.textContent=state.performanceMode?'● โหมดเล่นสด':'○ โหมดดูเพลง'; toast(state.performanceMode?'เริ่มบันทึกลำดับเพลง':'หยุดบันทึกลำดับเพลง');};
    els.searchResults.onclick=(e)=>{const b=e.target.closest('[data-song-id]');if(b)selectSong(b.dataset.songId);};
    els.nextSongs.onclick=(e)=>{const b=e.target.closest('[data-song-id]');if(b)selectSong(b.dataset.songId);};
    els.exportBtn.onclick=exportLibrary; els.importInput.onchange=()=>{const f=els.importInput.files?.[0];if(f)importLibrary(f);els.importInput.value='';}; els.folderBtn.onclick=chooseFolder;
  }

  async function init() {
    state.db=await openDB(); bindEvents(); bindImageGestures(); await seedDemoIfEmpty(); await reloadSongs();
    if (state.songs.length) await selectSong(state.songs[0].id,false); else renderCurrent();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(console.warn);
  }
  init().catch(e=>{console.error(e);toast('เกิดข้อผิดพลาดในการเปิดแอป');});
})();
