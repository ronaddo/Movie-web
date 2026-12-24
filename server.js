require("dotenv").config?.();
const express = require("express");
const cron = require("node-cron");
const { createClient } = require("@supabase/supabase-js");

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

let supabaseAdmin = null;
if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
  supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
  });
}

function requireConfigured(req, res, next) {
  if (!supabaseAdmin || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return res.status(503).json({ error: "Set Supabase environment variables first. See README." });
  }
  next();
}

async function requireAdmin(req, res, next) {
  try {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ error: "Sign in required." });
    const publicClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false }
    });
    const { data: { user }, error } = await publicClient.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: "Invalid session." });

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles").select("role").eq("id", user.id).single();
    if (profileError || profile?.role !== "admin") {
      return res.status(403).json({ error: "Admin access only." });
    }
    req.user = user;
    next();
  } catch (e) {
    res.status(500).json({ error: "Could not verify administrator." });
  }
}

app.get("/api/config", (req, res) => {
  res.json({
    supabaseUrl: SUPABASE_URL || "",
    supabaseAnonKey: SUPABASE_ANON_KEY || "",
    siteName: process.env.SITE_NAME || "CineHub"
  });
});

app.get("/api/movies", requireConfigured, async (req, res) => {
  const { q, genre, type } = req.query;
  let query = supabaseAdmin.from("movies").select("*").eq("status", "published")
    .order("created_at", { ascending: false }).limit(100);
  if (genre && genre !== "All") query = query.contains("genres", [genre]);
  if (type) query = query.eq("type", type);
  if (q) query = query.ilike("title", `%${q}%`);
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.get("/api/admin/movies", requireConfigured, requireAdmin, async (req, res) => {
  const { data, error } = await supabaseAdmin.from("movies")
    .select("*").order("created_at", { ascending: false }).limit(300);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.patch("/api/admin/movies/:id", requireConfigured, requireAdmin, async (req, res) => {
  const allowed = ["status", "title", "description", "poster_url", "watch_url", "trailer_url", "genres", "release_year", "type"];
  const update = {};
  for (const key of allowed) if (req.body[key] !== undefined) update[key] = req.body[key];
  const { data, error } = await supabaseAdmin.from("movies").update(update)
    .eq("id", req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

app.post("/api/admin/movies", requireConfigured, requireAdmin, async (req, res) => {
  const payload = { ...req.body, status: req.body.status || "draft", source: "manual" };
  delete payload.id;
  const { data, error } = await supabaseAdmin.from("movies").insert(payload).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

app.delete("/api/admin/movies/:id", requireConfigured, requireAdmin, async (req, res) => {
  const { error } = await supabaseAdmin.from("movies").delete().eq("id", req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ok: true });
});

// Import metadata candidates from Internet Archive. New items are always drafts;
// admins must verify the rights statement and playback availability before publishing.
async function importArchiveCandidates() {
  if (!supabaseAdmin) return { imported: 0, reason: "Supabase is not configured." };
  const url = "https://archive.org/advancedsearch.php?q=mediatype%3Amovies+AND+collection%3Afeature_films&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=year&fl%5B%5D=description&fl%5B%5D=licenseurl&fl%5B%5D=rights&rows=30&page=1&output=json";
  const response = await fetch(url);
  if (!response.ok) throw new Error("Internet Archive search failed");
  const body = await response.json();
  const docs = body?.response?.docs || [];
  let imported = 0;
  for (const doc of docs) {
    const identifier = doc.identifier;
    if (!identifier) continue;
    const rightsText = `${doc.licenseurl || ""} ${doc.rights || ""}`.toLowerCase();
    const licenseUrl = String(doc.licenseurl || "");
    const appearsOpenlyLicensed = /creativecommons\.org\/(publicdomain|licenses\/by|licenses\/by-sa)/i.test(licenseUrl)
      || /public domain|creative commons/i.test(rightsText);
    // Keep all candidates unpublished. The rights flag is a screening hint, not legal verification.
    const { data: exists } = await supabaseAdmin.from("movies")
      .select("id").eq("source_identifier", identifier).maybeSingle();
    if (exists) continue;
    const { error } = await supabaseAdmin.from("movies").insert({
      title: Array.isArray(doc.title) ? doc.title[0] : (doc.title || identifier),
      description: Array.isArray(doc.description) ? doc.description.join(" ").slice(0, 1800) : (doc.description || ""),
      release_year: Number(doc.year) || null,
      poster_url: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      watch_url: `https://archive.org/details/${encodeURIComponent(identifier)}`,
      source_identifier: identifier,
      source: "internet_archive",
      rights_review: appearsOpenlyLicensed ? "possible_open_license_verify" : "needs_manual_review",
      status: "draft",
      type: "movie",
      genres: []
    });
    if (!error) imported++;
  }
  return { imported, candidates: docs.length, note: "Imported as drafts. Verify each item's rights and playback terms before publishing." };
}

app.post("/api/admin/import", requireConfigured, requireAdmin, async (req, res) => {
  try {
    res.json(await importArchiveCandidates());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Optional daily metadata discovery. It never auto-publishes imported content.
if (process.env.AUTO_IMPORT === "true") {
  cron.schedule("0 5 * * *", () => importArchiveCandidates().catch(console.error));
}

app.get("*", (req, res) => res.sendFile(require("path").join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`CineHub running on port ${PORT}`));
