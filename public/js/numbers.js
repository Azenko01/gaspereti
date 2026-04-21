const grid = document.getElementById("numbersGrid");
const statusText = document.getElementById("statusText");
const modalBackdrop = document.getElementById("reserveModal");
const modalText = document.getElementById("modalText");
const confirmBtn = document.getElementById("confirmReserve");
let selectedNumber = null;

function openModal(number) {
  selectedNumber = number;
  modalText.textContent = `Do you want to reserve #${number}?`;
  modalBackdrop.style.display = "flex";
}

function closeModal() {
  modalBackdrop.style.display = "none";
  selectedNumber = null;
}

async function loadNumbers() {
  const data = await API.request("/api/numbers");
  statusText.textContent = `Only ${data.left} numbers left`;

  grid.innerHTML = data.numbers
    .map((n) => {
      const classes = ["number-card", n.status];
      const isRare = data.specialNumbers.includes(n.number);
      if (isRare) classes.push("special");
      return `<div class="${classes.join(" ")}" data-number="${n.number}" data-status="${n.status}">
        ${isRare ? '<span class="rare-tag">RARE</span>' : ""}
        <div>#${n.number}</div>
        ${n.status === "sold" ? '<div class="sold-overlay">SOLD OUT</div>' : ""}
      </div>`;
    })
    .join("");

  grid.querySelectorAll(".number-card.available").forEach((el) => {
    el.addEventListener("click", () => {
      if (!API.token) return (window.location.href = "/login.html");
      openModal(Number(el.dataset.number));
    });
  });
}

document.getElementById("closeModal").addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

confirmBtn.addEventListener("click", async () => {
  if (!selectedNumber) return;
  try {
    const res = await API.request(`/api/numbers/${selectedNumber}/reserve`, { method: "POST" });
    showToast(res.message, "ok");
    closeModal();
    await loadNumbers();
  } catch (err) {
    showToast(err.message, "err");
  }
});

loadNumbers().catch(() => {
  statusText.textContent = "Could not load numbers.";
});
setInterval(() => {
  loadNumbers().catch(() => {});
}, 5000);
