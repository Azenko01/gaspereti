requireAuth();

const stats = document.getElementById("adminStats");
const orders = document.getElementById("adminOrders");
const updateForm = document.getElementById("statusForm");
const feedback = document.getElementById("adminFeedback");
const numbersBody = document.getElementById("numbersTableBody");
const statusFilter = document.getElementById("statusFilter");
const numberSearch = document.getElementById("numberSearch");
let allNumbers = [];

async function loadAdmin() {
  const [data, numbersData] = await Promise.all([
    API.request("/api/admin/overview"),
    API.request("/api/admin/numbers")
  ]);

  allNumbers = numbersData.numbers;
  stats.innerHTML = `
    <div class="pill">Users: ${data.users}</div>
    <div class="pill">Free: ${data.numbers.free_count}</div>
    <div class="pill">Reserved: ${data.numbers.reserved_count}</div>
    <div class="pill">Sold: ${data.numbers.sold_count}</div>
  `;

  orders.innerHTML = data.recentOrders
    .map((o) => `<div class="panel">#${o.number} | ${o.email} | ${o.payment_status}</div>`)
    .join("");

  renderNumbersTable();
}

function renderNumbersTable() {
  const q = (numberSearch.value || "").trim();
  const status = statusFilter.value;
  const filtered = allNumbers.filter((n) => {
    const matchesStatus = status === "all" || n.status === status;
    const matchesQuery = !q || String(n.number).includes(q);
    return matchesStatus && matchesQuery;
  });

  numbersBody.innerHTML = filtered
    .map(
      (n) => `<tr>
        <td>#${n.number}</td>
        <td>${n.status}</td>
        <td>${n.email || "-"}</td>
        <td>${n.reserved_until || "-"}</td>
      </tr>`
    )
    .join("");
}

updateForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const number = Number(document.getElementById("targetNumber").value);
  const status = document.getElementById("targetStatus").value;
  try {
    await API.request(`/api/admin/numbers/${number}`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    feedback.textContent = `Updated #${number} to ${status}`;
    showToast(feedback.textContent, "ok");
    await loadAdmin();
  } catch (err) {
    feedback.textContent = err.message;
    feedback.classList.add("danger");
    showToast(err.message, "err");
  }
});

statusFilter?.addEventListener("change", renderNumbersTable);
numberSearch?.addEventListener("input", renderNumbersTable);

loadAdmin().catch((err) => {
  feedback.textContent = err.message;
  showToast(err.message, "err");
});
