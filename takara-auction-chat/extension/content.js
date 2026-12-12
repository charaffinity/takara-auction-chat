(function () {
  let currentAuctionId = null;
  let lastKnownBid = null;
  let bidObserver = null;

      // 1. Auto-detect logged-in Discord username directly from session storage or avatar
  function detectUsername() {
    // Method A: Check localStorage & sessionStorage for stored user session JSON
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key || key.startsWith("tchat_")) continue;
        try {
          const val = JSON.parse(store.getItem(key));
          const userObj = val?.user || val?.state?.user || val?.data?.user || val;
          const found = userObj?.global_name || userObj?.username || userObj?.displayName || userObj?.name;
          if (typeof found === "string" && found.length >= 2 && found.length <= 32) {
            return found;
          }
        } catch (_) {}
      }
    }

    // Method B: Find the user avatar <img> in the top navbar (top 80px) and read its alt or adjacent text
    const topImgs = Array.from(document.querySelectorAll("img")).filter((img) => {
      const rect = img.getBoundingClientRect();
      return rect.top >= 0 && rect.top < 80 && rect.width >= 20 && rect.width <= 48;
    });
    for (const img of topImgs) {
      if (img.alt && img.alt.toLowerCase() !== "logo" && img.alt.length <= 32) {
        return img.alt.trim();
      }
      const parentText = img.parentElement?.innerText?.trim();
      if (parentText && parentText.length >= 2 && parentText.length <= 32) {
        return parentText;
      }
    }

    return "Anonymous";
  }




  // 2. Build the floating chat box once
  const sidebar = document.createElement("div");
  sidebar.id = "takara-chat-sidebar";
  sidebar.style.display = "none"; // Hidden until on an auction page
  sidebar.innerHTML = `
    <div class="tchat-header">
      <span id="tchat-room-title">🔥 Auction Pit</span>
      <span id="tchat-user-badge" title="Click to change display name"></span>
    </div>
    <div id="tchat-messages" class="tchat-messages"></div>
    <div class="tchat-macros">
      <button type="button" data-bluff="Do you really want to bet this much? I'm going ALL IN! 💀">🚨 All-In Bluff</button>
      <button type="button" data-bluff="Enjoy overpaying for that mid card 😂">💸 Overpay</button>
    </div>
    <form id="tchat-form" class="tchat-form">
      <input id="tchat-input" type="text" placeholder="Talk trash..." maxlength="140" />
      <button type="submit">Send</button>
    </form>
  `;
  document.body.appendChild(sidebar);

  const messagesDiv = document.getElementById("tchat-messages");
  const roomTitle = document.getElementById("tchat-room-title");
  const userBadge = document.getElementById("tchat-user-badge");

  function getActiveUser() {
    return localStorage.getItem("tchat_custom_user") || detectUsername();
  }

  // Allow clicking username badge to set a custom trash-talk name
  userBadge.addEventListener("click", () => {
    const chosen = prompt("Enter your Auction Pit display name:", getActiveUser());
    if (chosen && chosen.trim()) {
      localStorage.setItem("tchat_custom_user", chosen.trim().slice(0, 24));
      userBadge.textContent = `👤 ${getActiveUser()}`;
    }
  });

  function appendMessage(msg) {
    const el = document.createElement("div");
    if (msg.type === "bluff") {
      el.className = "tchat-msg bluff-alert";
      el.textContent = `${msg.user}: ${msg.text}`;
    } else if (msg.type === "system") {
      el.className = "tchat-msg system-alert";
      el.textContent = msg.text;
    } else {
      el.className = "tchat-msg";
      el.textContent = `${msg.user}: ${msg.text}`;
    }
    messagesDiv.appendChild(el);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
  }

  // 3. Watch the DOM for live bid increases
  function startBidWatcher() {
    if (bidObserver) bidObserver.disconnect();
    lastKnownBid = null;

    bidObserver = new MutationObserver(() => {
      // Find the CURRENT BID amount (e.g., "32 Koban")
      const bodyText = document.body.innerText;
      const bidMatch = bodyText.match(/CURRENT BID\s+(\d+)\s*Koban/i);
      if (!bidMatch) return;

      const currentBid = parseInt(bidMatch[1], 10);
      if (lastKnownBid === null) {
        lastKnownBid = currentBid;
        return;
      }

      if (currentBid > lastKnownBid) {
        lastKnownBid = currentBid;
        // Try to grab the top bidder's name right below the "Bids" heading
        let topBidder = "Someone";
        const headings = Array.from(document.querySelectorAll("h2, h3, div, span"));
        const bidsHeader = headings.find((el) => /^Bids\s*\d*$/i.test(el.textContent.trim()));
        if (bidsHeader && bidsHeader.parentElement) {
          const rows = bidsHeader.parentElement.querySelectorAll("div");
          for (const row of rows) {
            const firstWord = row.textContent.trim().split(/\s+/)[0];
            if (firstWord && firstWord !== "Bids" && !/^\d+$/.test(firstWord)) {
              topBidder = firstWord;
              break;
            }
          }
        }

        appendMessage({
          type: "system",
          text: `⚡ ${topBidder} just pushed the bid to ${currentBid} Koban!`
        });
      }
    });

    bidObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // 4. Handle Next.js SPA route changes (/marche/164286 -> /marche/999999)
  function checkRoute() {
    const match = window.location.pathname.match(/^\/marche\/(\d+)/);
    if (!match) {
      sidebar.style.display = "none";
      currentAuctionId = null;
      if (bidObserver) bidObserver.disconnect();
      return;
    }

    const newAuctionId = match[1];
    sidebar.style.display = "flex";
    userBadge.textContent = `👤 ${getActiveUser()}`;

    if (newAuctionId !== currentAuctionId) {
      currentAuctionId = newAuctionId;
      roomTitle.textContent = `🔥 Auction Pit (#${currentAuctionId})`;
      messagesDiv.innerHTML = "";
      appendMessage({ type: "system", text: `Joined room #${currentAuctionId}. Ready to bluff!` });

      browser.runtime.sendMessage({ action: "connect", auctionId: currentAuctionId });
      startBidWatcher();
    }
  }

  // Poll URL every 500ms to catch Next.js client-side navigation
  setInterval(checkRoute, 500);
  checkRoute();

  // Receive incoming messages from background.js
  browser.runtime.onMessage.addListener((msg) => {
    if (msg.action === "incoming") {
      appendMessage(msg.data);
    }
  });

  // Send standard chat
  document.getElementById("tchat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("tchat-input");
    if (!input.value.trim() || !currentAuctionId) return;
    browser.runtime.sendMessage({
      action: "send",
      auctionId: currentAuctionId,
      payload: { user: getActiveUser(), text: input.value.trim(), type: "chat" }
    });
    input.value = "";
  });

  // Send one-click gaslighting macros
  sidebar.querySelectorAll("[data-bluff]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!currentAuctionId) return;
      browser.runtime.sendMessage({
        action: "send",
        auctionId: currentAuctionId,
        payload: {
          user: getActiveUser(),
          text: btn.getAttribute("data-bluff"),
          type: "bluff"
        }
      });
    });
  });
})();

