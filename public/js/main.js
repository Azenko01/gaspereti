async function bootstrapHome() {
  const counter = document.getElementById("leftCounter");
  const live = document.getElementById("liveActivity");
  const timer = document.getElementById("dropTimer");
  const endAt = Date.now() + 1000 * 60 * 60 * 24;

  try {
    const numbers = await API.request("/api/numbers");
    counter.textContent = `Only ${numbers.left} numbers left`;
  } catch {
    counter.textContent = "Live counter unavailable";
  }

  try {
    const activity = await API.request("/api/activity/live");
    live.innerHTML = activity
      .map((x) => `<div class="pill">${x.message}</div>`)
      .join("") || '<div class="muted">No activity yet.</div>';
  } catch {
    live.innerHTML = '<div class="muted">Activity feed unavailable.</div>';
  }

  if (timer) {
    const tick = () => {
      const diff = Math.max(0, endAt - Date.now());
      const h = String(Math.floor(diff / 3600000)).padStart(2, "0");
      const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
      const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
      timer.textContent = `Drop ends in ${h}:${m}:${s}`;
    };
    tick();
    setInterval(tick, 1000);
  }
}

bootstrapHome();
setInterval(bootstrapHome, 5000);
