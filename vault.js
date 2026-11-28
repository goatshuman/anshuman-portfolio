/* ============================================================
   vault.js — "Everything kept": 23 repo embers
   • pulls the user's public repos from the GitHub API
   • brightness follows push recency
   • hover/focus shows name + language; click opens the repo
   • soft fade/up reveal on scroll, static under reduced motion
   ============================================================ */

const API = "https://api.github.com/users/goatshuman/repos?per_page=100&sort=pushed&direction=desc";

export function initVault() {
  const host = document.querySelector("#threshold .scene__inner");
  if (!host) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const box = document.createElement("div");
  box.className = "vault";
  box.setAttribute("aria-label", "Repositories, newest first");
  host.appendChild(box);

  let revealed = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    box.classList.add("in");
  };

  if (reduce) reveal();
  else if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          reveal();
          io.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(box);
  } else {
    reveal();
  }

  fetch(API, { headers: { Accept: "application/vnd.github+json" } })
    .then((res) => {
      if (!res.ok) throw new Error("github " + res.status);
      return res.json();
    })
    .then((list) => {
      const repos = (Array.isArray(list) ? list : [])
        .slice()
        .sort((a, b) => new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0))
        .slice(0, 23);

      if (!repos.length) {
        const empty = document.createElement("span");
        empty.className = "vault__empty";
        empty.textContent = "no repositories found";
        box.appendChild(empty);
        return;
      }

      const span = Math.max(1, repos.length - 1);
      repos.forEach((repo, i) => {
        const b = 1 - (i / span) * 0.6; // newest 1 → oldest .4
        const a = document.createElement("a");
        a.className = "vault__repo";
        a.href = repo.html_url;
        a.target = "_blank";
        a.rel = "noreferrer";
        a.style.setProperty("--b", b.toFixed(2));
        a.style.marginTop = ((i * 7) % 13) + "px"; // loose, not a rigid grid
        a.setAttribute("aria-label", `${repo.name} — ${repo.language || "no language"}`);

        const label = document.createElement("span");
        label.className = "vault__label";
        const name = document.createElement("b");
        name.textContent = repo.name;
        const lang = document.createElement("i");
        lang.textContent = repo.language || "—";
        label.append(name, lang);
        a.appendChild(label);

        box.appendChild(a);
      });

      if (reduce) reveal();
    })
    .catch((err) => {
      console.info("vault: repositories unavailable —", err.message);
    });
}
