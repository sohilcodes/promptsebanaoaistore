const gplay = require("google-play-scraper");

module.exports = async (req, res) => {
  // Basic security headers
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Admin protection (Vercel Environment Variable me set karna)
  const adminKey = req.headers["x-admin-key"];
  if (!process.env.ADMIN_SECRET || adminKey !== process.env.ADMIN_SECRET) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const rawInput = (req.query.url || "").trim();
  if (!rawInput) {
    return res.status(400).json({ error: "Play Store URL or package ID required" });
  }

  // Sirf valid Android package ID extract karo (e.g., com.whatsapp)
  let appId = rawInput;
  if (rawInput.includes("id=")) {
    try {
      const parsed = new URL(rawInput);
      appId = parsed.searchParams.get("id") || "";
    } catch {
      return res.status(400).json({ error: "Invalid URL" });
    }
  }

  if (!/^[a-zA-Z0-9._]+$/.test(appId)) {
    return res.status(400).json({ error: "Invalid package ID" });
  }

  try {
    const data = await gplay.app({ appId, lang: "en", country: "in" });

    return res.status(200).json({
      id: appId.replace(/[^a-zA-Z0-9-]/g, "-").toLowerCase(),
      name: data.title,
      developer: data.developer,
      category: data.genre,
      version: data.version || "Latest",
      size: data.size || "Varies",
      rating: data.score ? data.score.toFixed(1) : "4.5",
      downloads: data.installs || "10K+",
      icon: data.icon,
      screenshots: (data.screenshots || []).slice(0, 5),
      tagline: data.summary || "",
      description: data.description || "",
      whatsNew: data.recentChanges
        ? data.recentChanges.split(/<br\s*\/?>|\n/).filter(Boolean).slice(0, 5)
        : ["Performance improvements and bug fixes."],
      playStoreUrl: data.url
    });
  } catch (err) {
    return res.status(404).json({ error: "App not found on Play Store" });
  }
};
