const form = document.getElementById("authForm");
const feedback = document.getElementById("feedback");
const mode = form?.dataset.mode;

if (form) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    feedback.textContent = "";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value.trim();
    const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";

    try {
      const data = await API.request(endpoint, {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      API.setToken(data.token);
      window.location.href = "/dashboard.html";
    } catch (err) {
      feedback.textContent = err.message;
      feedback.classList.add("danger");
    }
  });
}
