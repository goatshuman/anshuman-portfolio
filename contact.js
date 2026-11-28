/* ============================================================
   SAY HI — the box opens a small panel: name, then message. The
   message goes to a Discord webhook as an embed with the site's
   ember colour as its side bar. The URL is public in a static
   site, so a honeypot and a length cap keep obvious bots out.
   ============================================================ */

const WEBHOOK =
  "https://discord.com/api/webhooks/1576186164111474910/GyVKwlTtdKA5y2OLBsxEn7eMSYkwfTesPX97hO_CkxGbrr6_pIDPo4OwWMA41qHiuLOQ";

const EMBER = 0xe8622a;

const openBtn = document.getElementById("hiOpen");
const form = document.getElementById("hiForm");

if (openBtn && form) {
  const nameEl = document.getElementById("hiName");
  const textEl = document.getElementById("hiText");
  const sendBtn = document.getElementById("hiSend");
  const trapEl = document.getElementById("hiTrap");
  const statusEl = document.getElementById("hiStatus");

  const say = (message, state) => {
    statusEl.textContent = message;
    statusEl.dataset.state = state || "";
  };

  const sync = () => {
    sendBtn.disabled = !(nameEl.value.trim() && textEl.value.trim());
  };

  const open = () => {
    form.hidden = false;
    openBtn.style.display = "none";
    openBtn.setAttribute("aria-expanded", "true");
    nameEl.focus();
  };

  const close = () => {
    form.hidden = true;
    openBtn.style.display = "";
    openBtn.setAttribute("aria-expanded", "false");
  };

  openBtn.addEventListener("click", open);
  nameEl.addEventListener("input", sync);
  textEl.addEventListener("input", sync);

  // Enter in the name field moves on to the message
  nameEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      textEl.focus();
    }
  });

  // Enter in the message sends; Shift+Enter makes a new line
  textEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !form.hidden) {
      close();
      openBtn.focus();
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (trapEl.value) return; // honeypot: silently ignore bots

    const name = nameEl.value.trim();
    const text = textEl.value.trim();
    if (!name || !text) {
      say("name and message, please");
      (name ? textEl : nameEl).focus();
      return;
    }

    sendBtn.disabled = true;
    say("sending...");

    try {
      const res = await fetch(WEBHOOK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          embeds: [
            {
              author: { name: name.slice(0, 240) },
              description: text.slice(0, 3500),
              color: EMBER,
              timestamp: new Date().toISOString(),
              footer: { text: "sent from anshuman's site" }
            }
          ],
          allowed_mentions: { parse: [] }
        })
      });
      if (!res.ok) throw new Error(`http ${res.status}`);
      form.reset();
      sync();
      close();
      say("sent — thanks", "ok");
    } catch (err) {
      say("couldn't send, try again", "err");
      console.warn("say hi:", err.message);
    } finally {
      sync();
    }
  });
}
