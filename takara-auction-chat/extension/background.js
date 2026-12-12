let pollTimer = null;

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg.action === "connect") {
    const tabId = sender.tab.id;
    const auctionId = msg.auctionId;
    let cursor = 0;

    if (pollTimer) clearInterval(pollTimer);

    pollTimer = setInterval(async () => {
      try {
        const res = await fetch(`http://localhost:8000/messages/${auctionId}?since=${cursor}`);
        const data = await res.json();
        if (data.messages && data.messages.length > 0) {
          cursor = data.total;
          data.messages.forEach((m) => {
            browser.tabs.sendMessage(tabId, { action: "incoming", data: m });
          });
        }
      } catch (err) {
        console.error("[Auction Pit] Poll error:", err);
      }
    }, 800);
  } else if (msg.action === "send") {
    fetch(`http://localhost:8000/messages/${msg.auctionId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg.payload)
    }).catch((err) => console.error("[Auction Pit] Send error:", err));
  }
});
