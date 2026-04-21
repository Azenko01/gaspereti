requireAuth();

const list = document.getElementById("ownedNumbers");
const payStatus = document.getElementById("paymentStatus");
const userEmail = document.getElementById("userEmail");
const logoutBtn = document.getElementById("logoutBtn");

logoutBtn?.addEventListener("click", () => {
  API.clearToken();
  window.location.href = "/";
});

function nftCard(item) {
  return `
  <div class="nft-card">
    <div class="muted">GASPERETY DIGITAL IDENTITY</div>
    <div class="nft-id">#${item.number}</div>
    <div>OWNER: VERIFIED</div>
    <div>Status: ${item.status.toUpperCase()}</div>
    <div class="muted">Payment: ${(item.payment_status || "pending").toUpperCase()}</div>
    ${item.status === "reserved" ? `<button class="btn primary" data-pay="${item.number}">Pay now</button>` : ""}
  </div>`;
}

async function loadDashboard() {
  const data = await API.request("/api/me");
  userEmail.textContent = data.user.email;
  list.innerHTML = data.numbers.length
    ? data.numbers.map(nftCard).join("")
    : '<div class="muted">No numbers yet. Reserve your identity.</div>';

  payStatus.textContent = "Your reservations expire after 10 minutes if unpaid.";

  list.querySelectorAll("[data-pay]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const number = Number(btn.dataset.pay);
        const session = await API.request("/api/payments/create-checkout-session", {
          method: "POST",
          body: JSON.stringify({ number })
        });
        window.location.href = session.url;
      } catch (err) {
        showToast(err.message, "err");
      }
    });
  });
}

loadDashboard().catch((err) => {
  payStatus.textContent = err.message;
  showToast(err.message, "err");
});
