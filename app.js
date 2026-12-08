
const SUPABASE_URL = 'https://bshjphnzwyjywvbxiubl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_NV7kwRXuF6oS92O1ITqRzA_N3CjpROu';

const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false
  }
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
      try {
        const payload = await error.context.json();
        detail = payload.error || detail;
      } catch (_) {}
    }
    throw new Error(detail);
  }

  if (data?.error) throw new Error(data.error);
  return data;
}

async function loadProfile(session, fallbackId) {
  const { data, error } = await client
    .from('profiles')
    .select('short_id, username')
    .eq('user_id', session.user.id)
    .maybeSingle();

  $('profile-id').textContent = data?.short_id || fallbackId || '----';
  $('profile-name').textContent = data?.username || 'Пользователь';
}

async function openMain(session, shortId) {
  await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token
  });

  await loadProfile(session, shortId);

  $('auth-screen').classList.add('hidden');
  $('main-screen').classList.remove('hidden');
  showPage('chats');
}

function showPage(page) {
  const chats = page === 'chats';

  $('chats-page').classList.toggle('hidden', !chats);
  $('profile-page').classList.toggle('hidden', chats);
  $('chats-tab').classList.toggle('active', chats);
  $('profile-tab').classList.toggle('active', !chats);
  $('page-title').textContent = chats ? 'Чаты' : 'Профиль';
}

$('chats-tab').addEventListener('click', () => showPage('chats'));
$('profile-tab').addEventListener('click', () => showPage('profile'));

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
    showMessage('Свободный ID подобран.', true);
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

  if (!/^\d{4}$/.test(shortId)) {
    showMessage('ID должен состоять ровно из 4 цифр.');
    return;
  }

  if (password.length < 8 || password.length > 128) {
    showMessage('Пароль должен содержать от 8 до 128 символов.');
    return;
  }

  button.disabled = true;
  button.textContent = mode === 'register' ? 'Создаём аккаунт…' : 'Входим…';
  showMessage('');

  try {
    if (mode === 'register') {
      const created = await callAuth({
        action: 'register',
        short_id: shortId,
        password
      });

      const login = await callAuth({
        action: 'login',
        short_id: created.short_id,
        password
      });

      await openMain(login.session, created.short_id);
    } else {
      const login = await callAuth({
        action: 'login',
        short_id: shortId,
        password
      });

      await openMain(login.session, login.short_id);
    }
  } catch (error) {
    showMessage(error.message || 'Не удалось выполнить запрос.');
  } finally {
    button.disabled = false;
    button.textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти';
  }
});

$('new-chat-button').addEventListener('click', () => {
  alert('Создание чатов подключим следующим этапом.');
});

$('logout-button').addEventListener('click', async () => {
  await client.auth.signOut();
  $('main-screen').classList.add('hidden');
  $('auth-screen').classList.remove('hidden');
  $('password').value = '';
  setMode('login');
});

(async function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(console.warn);
  }

  const { data } = await client.auth.getSession();
  const session = data?.session;

  if (session) {
    const shortId = session.user?.email?.slice(0, 4) || '----';
    await loadProfile(session, shortId);
    $('auth-screen').classList.add('hidden');
    $('main-screen').classList.remove('hidden');
    showPage('chats');
  }
})();
