// client-side app
(async function(){
  if(location.pathname.endsWith('index.html') || location.pathname === '/'){
    const auth = sessionStorage.getItem('congrl_auth');
    if(!auth){ window.location.href='login.html'; return; }
  }
  const nowEl = document.getElementById('now');
  function setNow(){ nowEl.innerText = new Date().toLocaleString(); }
  setNow(); setInterval(setNow,1000);

  const typeSelect = document.getElementById('typeSelect');
  const regionSelect = document.getElementById('regionSelect');
  const rodoviaSelect = document.getElementById('rodoviaSelect');
  const searchInput = document.getElementById('searchInput');
  const newsList = document.getElementById('newsList');

  const dnit = await fetch('data/dnit_br_list.json').then(r=>r.json()).catch(()=>[]);
  const conc = await fetch('data/concessionarias.json').then(r=>r.json()).catch(()=>[]);
  rodoviaSelect.innerHTML = '<option value="">Todas</option>';
  dnit.forEach(d=> rodoviaSelect.innerHTML += `<option value="${d.code}">${d.code}</option>`);
  rodoviaSelect.innerHTML += '<option disabled>──────── Concessionárias ────────</option>';
  conc.forEach(c=> rodoviaSelect.innerHTML += `<option value="${c.rodovias}">${c.concessionaria} — ${c.rodovias}</option>`);
  document.getElementById('concessList').innerHTML = conc.map(c=>`<div><strong>${c.concessionaria}</strong><div style="font-size:13px">${c.rodovias} — ${c.extensao_km} km</div></div>`).join('');

  // charts
  const typesCtx = document.getElementById('chartTypes').getContext('2d');
  const regionsCtx = document.getElementById('chartRegions').getContext('2d');
  const chartTypes = new Chart(typesCtx,{type:'bar',data:{labels:[],datasets:[{label:'Ocorrências',data:[],backgroundColor:'#0d47a1'}]},options:{responsive:true,maintainAspectRatio:false}});
  const chartRegions = new Chart(regionsCtx,{type:'doughnut',data:{labels:[],datasets:[{data:[],backgroundColor:['#0d47a1','#1976d2','#42a5f5','#90caf9','#64b5f6']}]},options:{responsive:true,maintainAspectRatio:false}});

  const map = L.map('map',{scrollWheelZoom:false}).setView([-15.78,-47.93],4);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'}).addTo(map);
  const markers = L.layerGroup().addTo(map);

  function detectType(text){ text = (text||'').toLowerCase(); if(/acidente|capot|colisão|colisao|batida|ferido/.test(text)) return 'Acidente'; if(/roubo|assalto/.test(text)) return 'Roubo'; if(/furto/.test(text)) return 'Furto'; if(/interdi|bloqueio|obra|manuten/.test(text)) return 'Interdição'; if(/porto|navio|marítimo|maritimo/.test(text)) return 'Portos/Marítimos'; if(/sindicat|greve/.test(text)) return 'Sindicatos/Greves'; if(/trânsito|transito|lentidão|engarrafamento/.test(text)) return 'Trânsito'; return 'Outros'; }
  function detectRoad(text){ const m = (text||'').match(/(BR[-\s]?\d{1,4})/i); return m? m[0].replace(/\s/,'').toUpperCase() : ''; }
  function detectRegion(text){ text = (text||'').toLowerCase(); if(/acre|amazona|roraima|rondonia|para\b|amapa/.test(text)) return 'Norte'; if(/bahia|sergipe|alagoas|paraíba|paraiba|pernambuco|ceara|maranh[aã]/.test(text)) return 'Nordeste'; if(/goi[aá]s|mato grosso do sul|mato grosso|distrito federal|df/.test(text)) return 'Centro-Oeste'; if(/são paulo|sao paulo|minas gerais|rio de janeiro|espírito santo|espirito santo/.test(text)) return 'Sudeste'; if(/paraná|parana|santa catarina|rio grande do sul/.test(text)) return 'Sul'; return 'Outras'; }

  async function fetchFeeds(){
    const feeds = ["https://g1.globo.com/rss/g1/brasil/","https://www.r7.com/rss.xml","https://www.gov.br/prf/pt-br/assuntos/noticias/rss"];
    const items = [];
    for(const url of feeds){
      try{
        const res = await fetch('https://api.allorigins.win/raw?url='+encodeURIComponent(url));
        const txt = await res.text();
        const doc = new DOMParser().parseFromString(txt,'text/xml');
        doc.querySelectorAll('item').forEach(it=>{
          const title = it.querySelector('title') ? it.querySelector('title').textContent : '';
          const link = it.querySelector('link') ? it.querySelector('link').textContent : (it.querySelector('guid')?it.querySelector('guid').textContent:'');
          const pubDate = it.querySelector('pubDate') ? it.querySelector('pubDate').textContent : '';
          const desc = it.querySelector('description') ? it.querySelector('description').textContent : '';
          const obj = {title,link,pubDate,snippet:desc,source:url};
          obj.type = detectType(title+' '+desc);
          obj.road = detectRoad(title+' '+desc);
          obj.region = detectRegion(title+' '+desc);
          items.push(obj);
        });
      }catch(e){ console.warn('feed fail',e); }
    }
    if(items.length===0){
      return fetch('data/mock_data.json').then(r=>r.json());
    }
    return items;
  }

  function renderNews(list){ newsList.innerHTML = ''; list.forEach(it=>{ const div=document.createElement('div'); div.className='noticia'; div.innerHTML=`<a href="${it.link}" target="_blank"><h4>${it.title}</h4></a><div class="meta">${it.source} • ${it.pubDate} • <strong>${it.type}</strong> ${it.road? ' • '+it.road : ''}</div><p>${it.snippet}</p>`; newsList.appendChild(div); }); }

  function updateStats(list){ document.getElementById('statTotal').innerText = list.length; document.getElementById('statAcc').innerText = list.filter(i=>i.type==='Acidente').length; document.getElementById('statInt').innerText = list.filter(i=>i.type==='Interdição').length; document.getElementById('statTheft').innerText = list.filter(i=>i.type==='Roubo' || i.type==='Furto').length; }

  function updateCharts(list){ const byType={}; list.forEach(i=> byType[i.type] = (byType[i.type]||0)+1); chartTypes.data.labels = Object.keys(byType); chartTypes.data.datasets[0].data = Object.values(byType); chartTypes.update(); const byRegion={}; list.forEach(i=> byRegion[i.region] = (byRegion[i.region]||0)+1); chartRegions.data.labels = Object.keys(byRegion); chartRegions.data.datasets[0].data = Object.values(byRegion); chartRegions.update(); }

  async function addMarkers(list){ markers.clearLayers(); for(const it of list){ let lat = it.lat, lon = it.lon; if(!lat || !lon){ const q = encodeURIComponent((it.road || it.region || it.title).slice(0,80) + ' Brasil'); try{ const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&q='+q+'&limit=1'); const j = await r.json(); if(j && j[0]){ lat = parseFloat(j[0].lat); lon = parseFloat(j[0].lon); } }catch(e){} } if(lat && lon){ const emoji = it.type==='Acidente'?'🚗':(it.type==='Interdição'?'🚧':(it.type==='Roubo'?'🚨':'⚠️')); const icon = L.divIcon({html:`<div style="background:#0d47a1;color:#fff;border-radius:50%;width:28px;height:28px;display:flex;align-items:center;justify-content:center">${emoji}</div>`,className:''}); const m = L.marker([lat,lon],{icon}).addTo(markers); m.bindPopup(`<strong>${it.title}</strong><br>${it.source} • ${it.pubDate}<br><a href="${it.link}" target="_blank">Ver fonte</a>`); } } const layers = markers.getLayers(); if(layers.length){ const group = L.featureGroup(layers); map.fitBounds(group.getBounds().pad(0.2)); } }

  async function loadAll(){
    document.getElementById('lastFetch').innerText = 'Buscando...';
    const all = await fetchFeeds();
    localStorage.setItem('congrl_cache', JSON.stringify({items:all, fetched:new Date().toISOString()}));
    applyFilters();
  }

  function applyFilters(){
    const cache = JSON.parse(localStorage.getItem('congrl_cache')||'{"items":[]}');
    let list = cache.items || [];
    const q = (searchInput.value||'').toLowerCase();
    const type = typeSelect.value;
    const region = regionSelect.value;
    const rod = rodoviaSelect.value;
    list = list.filter(i=>{
      if(q && (i.title+i.snippet+i.source).toLowerCase().indexOf(q)===-1) return false;
      if(type && i.type!==type) return false;
      if(region && i.region!==region) return false;
      if(rod && rod.length && !( (i.road && i.road.indexOf(rod)!==-1) || (i.road===rod) )) return false;
      return true;
    });
    renderNews(list); updateStats(list); updateCharts(list); addMarkers(list);
    document.getElementById('lastFetch').innerText = new Date().toLocaleString();
  }

  document.getElementById('btnUpdate').addEventListener('click', loadAll);
  document.getElementById('btnCSV').addEventListener('click', ()=>{
    const cache = JSON.parse(localStorage.getItem('congrl_cache')||'{"items":[]}'); const items = cache.items||[]; if(!items.length){ alert('Sem dados'); return; }
    const rows=[['Data Baixada','Título','Fonte','Data da Notícia','Link','Tipo','Rodovia']]; const now = new Date().toLocaleString();
    items.forEach(it=> rows.push([now,it.title||'',it.source||'',it.pubDate||'',it.link||'',it.type||'',it.road||'']));
    const csv = rows.map(r=> r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(';')).join('\n'); const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='congrl_noticias.csv'; a.click();
  });
  document.getElementById('btnPDF').addEventListener('click', async ()=>{
    const { jsPDF } = window.jspdf; const doc = new jsPDF(); doc.setFontSize(16); doc.text('TORRES - Central Operacional News (CON)',14,20); doc.setFontSize(12); doc.text('Relatório — '+new Date().toLocaleString(),14,30); const cache=JSON.parse(localStorage.getItem('congrl_cache')||'{"items":[]}'); const items=cache.items||[]; let y=40; for(let i=0;i<Math.min(10,items.length);i++){ const it=items[i]; doc.setFontSize(11); doc.text(`${i+1}. ${it.title}`,14,y); y+=6; doc.setFontSize(9); doc.text(`Fonte: ${it.source} • ${it.pubDate} • Tipo: ${it.type}`,14,y); y+=6; if(y>260){ doc.addPage(); y=20; } } doc.save('congrl_relatorio.pdf');
  });

  // initial
  await loadAll();
  // auto every 30 min
  setInterval(()=> loadAll(),1000*60*30);

})();