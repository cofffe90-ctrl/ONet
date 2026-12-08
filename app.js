
const SUPABASE_URL = 'https://bshjphnzwyjywvbxiubl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_NV7kwRXuF6oS92O1ITqRzA_N3CjpROu';

const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

const $ = (id) => document.getElementById(id);
let mode = 'register';

function showMessage(text, success = false) {
  const el = $('auth-message');
  el.textContent = text;
  el.classList.toggle('success', success);
}

function setMode(nextMode) {
  mode = nextMode;
  const registering = mode === 'register';
  $('register-tab').classList.toggle('active', registering);
  $('login-tab').classList.toggle('active', !registering);
  $('pick-id').classList.toggle('hidden', !registering);
  $('strength-wrap').classList.toggle('hidden', !registering);
  $('password').autocomplete = registering ? 'new-password' : 'current-password';
  $('submit-button').textContent = registering ? 'Создать аккаунт' : 'Войти';
  $('short-id').placeholder = 'Например, 5370';
  $('password').value = '';
  showMessage('');
  updateStrength();
}

function updateStrength() {
  const value = $('password').value;
  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-ZА-Я]/.test(value)) score++;
  if (/[a-zа-я]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-zА-Яа-я0-9]/.test(value)) score++;
  const percent = [0, 20, 40, 60, 80, 100][score];
  $('strength-bar').style.width = percent + '%';
  $('strength-bar').style.background = score < 2 ? '#d44' : score < 4 ? '#e5a000' : '#16803c';
  $('strength-label').textContent = !value ? 'Надёжность пароля' : score < 2 ? 'Слабый пароль' : score < 4 ? 'Средний пароль' : 'Надёжный пароль';
}

async function callAuth(body) {
  const { data, error } = await client.functions.invoke('onet-auth', { body });
  if (error) {
    let detail = error.message || 'Ошибка соединения';
    if (error.context && typeof error.context.json === 'function') {
      try { const payload = await error.context.json(); detail = payload.error || detail; } catch (_) {}
    }
    throw new Error(detail);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

async function enterApp(session, shortId) {
  const { error } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token
  });
  if (error) throw error;
  $('account-id').textContent = shortId;
  $('auth-screen').classList.add('hidden');
  $('home-screen').classList.remove('hidden');
}

$('register-tab').addEventListener('click', () => setMode('register'));
$('login-tab').addEventListener('click', () => setMode('login'));
$('password').addEventListener('input', updateStrength);
$('short-id').addEventListener('input', () => {
  $('short-id').value = $('short-id').value.replace(/\D/g, '').slice(0, 4);
});

$('pick-id').addEventListener('click', async () => {
  const button = $('pick-id');
  button.disabled = true;
  button.textContent = 'Ищу…';
  showMessage('');
  try {
    const result = await callAuth({ action: 'pick-id' });
    $('short-id').value = result.short_id;
    showMessage('Свободный ID подобран. Можешь использовать его.', true);
  } catch (error) {
    showMessage(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Подобрать';
  }
});

$('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('submit-button');
  const shortId = $('short-id').value.trim();
  const password = $('password').value;
  if (!/^\d{4}$/.test(shortId)) return showMessage('ID должен состоять ровно из 4 цифр.');
  if (password.length < 8 || password.length > 128) return showMessage('Пароль должен содержать от 8 до 128 символов.');
  button.disabled = true;
  button.textContent = mode === 'register' ? 'Создаём аккаунт…' : 'Входим…';
  showMessage('');
  try {
    if (mode === 'register') {
      const created = await callAuth({ action: 'register', short_id: shortId, password });
      const login = await callAuth({ action: 'login', short_id: created.short_id, password });
      await enterApp(login.session, created.short_id);
    } else {
      const login = await callAuth({ action: 'login', short_id: shortId, password });
      await enterApp(login.session, login.short_id);
    }
  } catch (error) {
    showMessage(error.message || 'Не удалось выполнить запрос. Попробуй ещё раз.');
  } finally {
    button.disabled = false;
    button.textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти';
  }
});

$('logout-button').addEventListener('click', async () => {
  await client.auth.signOut();
  $('home-screen').classList.add('hidden');
  $('auth-screen').classList.remove('hidden');
  $('password').value = '';
  setMode('login');
});

(async function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('PWA worker:', error));
  }
  const { data } = await client.auth.getSession();
  const session = data?.session;
  if (session) {
    const shortId = session.user?.email?.slice(0, 4) || '----';
    $('account-id').textContent = shortId;
    $('auth-screen').classList.add('hidden');
    $('home-screen').classList.remove('hidden');
  }
})();
