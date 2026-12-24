let supabase = null, session = null, allMovies = [];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function init() {
  $("year").textContent = new Date().getFullYear();
  document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => $(b.dataset.close).classList.remove("open"));
  const cfg = await fetch("/api/config").then(r => r.json());
  if (cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase) {
    supabase = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data } = await supabase.auth.getSession(); session = data.session;
    supabase.auth.onAuthStateChange((_event, s) => { session = s; });
    await loadMovies();
  } else {
    $("movie-grid").innerHTML = '<div class="empty">Database not configured yet. Follow the setup steps in README to connect Supabase.</div>';
  }
  $("search").addEventListener("input", renderMovies);
  $("genre").addEventListener("change", renderMovies);
  $("admin-open").onclick = openAdmin;
  $("login").onclick = login;
  $("logout").onclick = async () => { await supabase.auth.signOut(); session=null; showLogin(); };
  $("import").onclick = importMovies;
  $("add-movie").onclick = () => showForm();
  $("cancel-form").onclick = () => $("movie-form").hidden = true;
  $("movie-form").onsubmit = saveMovie;
}
async function loadMovies() {
  try {
    const r = await fetch("/api/movies"); allMovies = r.ok ? await r.json() : [];
    renderMovies();
  } catch { $("movie-grid").innerHTML = '<div class="empty">Could not load movies. Check your database setup.</div>'; }
}
function renderMovies() {
  const q = $("search").value.toLowerCase(), genre = $("genre").value;
  const list = allMovies.filter(m => (!q || m.title.toLowerCase().includes(q)) && (genre==="All" || (m.genres||[]).includes(genre)));
  $("movie-grid").innerHTML = list.length ? list.map(m => `<article class="movie-card" data-id="${esc(m.id)}"><div class="movie-poster">${m.poster_url ? `<img loading="lazy" src="${esc(m.poster_url)}" alt="${esc(m.title)}" onerror="this.remove()">` : '<div class="poster-placeholder">▶</div>'}</div><div class="movie-meta"><h3>${esc(m.title)}</h3><span>${esc(m.release_year || "Year unknown")} · ${esc((m.genres||[]).slice(0,2).join(", ") || "Film")}</span></div></article>`).join("") : '<div class="empty">No titles found. Try another search.</div>';
  document.querySelectorAll(".movie-card").forEach(card => card.onclick = () => showDetail(allMovies.find(m => String(m.id)===card.dataset.id)));
}
function showDetail(m) {
  if (!m) return;
  $("detail-content").innerHTML = `<div class="detail-layout">${m.poster_url ? `<img src="${esc(m.poster_url)}" alt="">` : '<div class="poster-placeholder">▶</div>'}<div><div class="eyebrow">${esc(m.type || "MOVIE")} · ${esc(m.release_year || "")}</div><h2>${esc(m.title)}</h2><p>${esc(m.description || "No description available.")}</p><p class="muted">${esc((m.genres||[]).join(" · "))}</p>${m.watch_url ? `<a class="primary" target="_blank" rel="noopener noreferrer" href="${esc(m.watch_url)}">View authorized source ↗</a>` : '<span class="muted">No viewing link available.</span>'}${m.trailer_url ? `<p><a target="_blank" rel="noopener noreferrer" href="${esc(m.trailer_url)}">Watch trailer ↗</a></p>` : ""}</div></div>`;
  $("detail-modal").classList.add("open");
}
function openAdmin(){ $("admin-modal").classList.add("open"); session ? showDashboard() : showLogin(); }
function showLogin(){ $("login-view").hidden=false; $("dashboard").hidden=true; }
async function login(){
  $("login-error").textContent="";
  const {data,error}=await supabase.auth.signInWithPassword({email:$("email").value,password:$("password").value});
  if(error){$("login-error").textContent=error.message;return;}
  session=data.session; await showDashboard();
}
async function api(path, options={}) {
  const r=await fetch(path,{...options,headers:{"Content-Type":"application/json","Authorization":`Bearer ${session.access_token}`,...(options.headers||{})}});
  const data=await r.json(); if(!r.ok) throw new Error(data.error||"Request failed"); return data;
}
async function showDashboard(){
  $("login-view").hidden=true; $("dashboard").hidden=false; $("movie-form").hidden=true;
  try{
    const movies=await api("/api/admin/movies");
    $("total-count").textContent=movies.length;
    $("pending-count").textContent=movies.filter(m=>m.status!=="published").length;
    $("admin-list").innerHTML=movies.map(m=>`<div class="admin-row">${m.poster_url?`<img src="${esc(m.poster_url)}" alt="">`:""}<div class="row-info"><b>${esc(m.title)}</b><small>${esc(m.status)} · ${esc(m.source||"manual")}</small></div><button class="outline" data-edit="${esc(m.id)}">Edit</button>${m.status!=="published"?`<button class="primary" data-publish="${esc(m.id)}">Publish</button>`:`<button class="outline" data-unpublish="${esc(m.id)}">Unpublish</button>`}<button class="outline" data-delete="${esc(m.id)}">×</button></div>`).join("") || '<p class="muted">No titles yet. Import candidates or add a movie.</p>';
    document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>showForm(movies.find(m=>m.id===b.dataset.edit)));
    document.querySelectorAll("[data-publish]").forEach(b=>b.onclick=()=>changeStatus(b.dataset.publish,"published"));
    document.querySelectorAll("[data-unpublish]").forEach(b=>b.onclick=()=>changeStatus(b.dataset.unpublish,"draft"));
    document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>deleteMovie(b.dataset.delete));
  }catch(e){$("admin-list").textContent=e.message;}
}
async function changeStatus(id,status){try{await api(`/api/admin/movies/${id}`,{method:"PATCH",body:JSON.stringify({status})});await showDashboard();await loadMovies();}catch(e){alert(e.message)}}
async function deleteMovie(id){if(!confirm("Delete this title?"))return;try{await api(`/api/admin/movies/${id}`,{method:"DELETE"});await showDashboard();await loadMovies();}catch(e){alert(e.message)}}
async function importMovies(){
  $("import-result").textContent="Searching Internet Archive for metadata candidates…";
  try{const r=await api("/api/admin/import",{method:"POST",body:"{}"});$("import-result").textContent=`Added ${r.imported} new draft candidates. ${r.note||""}`;await showDashboard();}
  catch(e){$("import-result").textContent=e.message;}
}
function showForm(m){
  $("movie-form").hidden=false;
  $("movie-id").value=m?.id||"";
  $("m-title").value=m?.title||"";$("m-description").value=m?.description||"";
  $("m-poster").value=m?.poster_url||"";$("m-watch").value=m?.watch_url||"";
  $("m-trailer").value=m?.trailer_url||"";$("m-year").value=m?.release_year||"";
  $("m-genres").value=(m?.genres||[]).join(", ");$("m-type").value=m?.type||"movie";
  $("movie-form").scrollIntoView({behavior:"smooth",block:"center"});
}
async function saveMovie(e){
  e.preventDefault();
  const id=$("movie-id").value;
  const payload={title:$("m-title").value,description:$("m-description").value,poster_url:$("m-poster").value||null,watch_url:$("m-watch").value||null,trailer_url:$("m-trailer").value||null,release_year:Number($("m-year").value)||null,genres:$("m-genres").value.split(",").map(x=>x.trim()).filter(Boolean),type:$("m-type").value};
  try{await api(id?`/api/admin/movies/${id}`:"/api/admin/movies",{method:id?"PATCH":"POST",body:JSON.stringify(payload)});$("movie-form").hidden=true;await showDashboard();await loadMovies();}
  catch(e){alert(e.message)}
}
init();