/** HTML of the "connection settings" window (served at app://buildcheck/__settings). */
export function settingsPageHtml(): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Настройки подключения</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; font: 14px/1.5 "Segoe UI", system-ui, sans-serif; background: Canvas; color: CanvasText; }
  h1 { margin: 0 0 6px; font-size: 18px; font-weight: 600; }
  p { margin: 0 0 16px; opacity: .75; }
  label { display: block; margin-bottom: 6px; font-weight: 600; }
  input { width: 100%; padding: 9px 11px; font: inherit; border: 1px solid GrayText; border-radius: 6px; background: Field; color: FieldText; }
  input:focus-visible, button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
  .hint { margin: 6px 0 0; font-size: 12px; }
  .status { min-height: 22px; margin: 14px 0; font-size: 13px; }
  .status[data-kind="ok"] { color: #1a7f37; }
  .status[data-kind="error"] { color: #cf222e; }
  .actions { display: flex; gap: 8px; justify-content: flex-end; }
  button { padding: 8px 16px; font: inherit; border-radius: 6px; border: 1px solid GrayText; background: ButtonFace; color: ButtonText; cursor: pointer; }
  button.primary { background: #1f6feb; border-color: #1f6feb; color: #fff; }
  button:disabled { opacity: .55; cursor: default; }
</style>
</head>
<body>
<h1>Настройки подключения</h1>
<p>Адрес сервера BuildCheck, с которым работает приложение.</p>
<form id="form" novalidate>
  <label for="url">Адрес сервера</label>
  <input id="url" name="url" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://buildcheck.example.ru" required>
  <p class="hint">Например: https://localhost — для сервера, запущенного на этом компьютере.</p>
  <div id="status" class="status" role="status" aria-live="polite"></div>
  <div class="actions">
    <button type="button" id="check">Проверить связь</button>
    <button type="button" id="cancel">Отмена</button>
    <button type="submit" class="primary" id="save">Сохранить</button>
  </div>
</form>
<script>
  const api = window.buildcheckSettings;
  const input = document.getElementById("url");
  const status = document.getElementById("status");
  const buttons = [...document.querySelectorAll("button")];
  const show = (kind, text) => { status.dataset.kind = kind; status.textContent = text; };
  const busy = (on) => buttons.forEach((b) => (b.disabled = on));

  api.get().then((s) => { input.value = s.apiBaseUrl; input.select(); });

  document.getElementById("check").addEventListener("click", async () => {
    busy(true); show("", "Проверяем связь…");
    const result = await api.test(input.value);
    show(result.ok ? "ok" : "error", result.message);
    busy(false);
  });
  document.getElementById("cancel").addEventListener("click", () => api.close());
  document.getElementById("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    busy(true);
    const result = await api.save(input.value);
    if (!result.ok) { show("error", result.message); busy(false); }
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") api.close(); });
</script>
</body>
</html>`;
}
