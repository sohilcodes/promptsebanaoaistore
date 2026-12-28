module.exports = async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");

  // 1. Admin secret check (hackers blocked)
  const adminKey = req.headers["x-admin-key"];
  if (!process.env.ADMIN_SECRET || adminKey !== process.env.ADMIN_SECRET) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO; // e.g. "username/novastore"
  if (!token || !repo) {
    return res.status(500).json({ error: "GITHUB_TOKEN or GITHUB_REPO missing in Vercel env" });
  }

  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiUrl = `https://api.github.com/repos/${repo}/contents/apps.json`;
  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "novastore-admin"
  };

  try {
    // 2. Existing apps.json read karo (agar nahi hai to empty array se start)
    let apps = [];
    let sha = undefined;
    const getRes = await fetch(apiUrl, { headers: ghHeaders });

    if (getRes.ok) {
      const file = await getRes.json();
      sha = file.sha;
      const decoded = Buffer.from(file.content, "base64").toString("utf8");
      apps = JSON.parse(decoded);
      if (!Array.isArray(apps)) apps = [];
    } else if (getRes.status !== 404) {
      const errText = await getRes.text();
      return res.status(502).json({ error: `GitHub read failed: ${errText}` });
    }

    // 3. Parse request body safely
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

    if (req.method === "POST") {
      if (!body.name || !body.downloadUrl || !String(body.downloadUrl).startsWith("https://")) {
        return res.status(400).json({ error: "Valid name and https:// downloadUrl required" });
      }

      if (body.featured) {
        apps = apps.map((a) => ({ ...a, featured: false }));
      }

      const idx = apps.findIndex((a) => a.id === body.id);
      if (idx >= 0) {
        apps[idx] = body; // update existing
      } else {
        apps.unshift(body); // add at top
      }
    } else if (req.method === "DELETE") {
      if (!body.id) return res.status(400).json({ error: "App id required" });
      apps = apps.filter((a) => a.id !== body.id);
    }

    // 4. Updated apps.json GitHub pe commit karo
    const content = Buffer.from(JSON.stringify(apps, null, 2), "utf8").toString("base64");
    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers: { ...ghHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: req.method === "POST" ? `Publish app: ${body.name}` : `Remove app: ${body.id}`,
        content,
        sha
      })
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      return res.status(502).json({ error: `GitHub save failed: ${errText}` });
    }

    return res.status(200).json({ ok: true, count: apps.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
