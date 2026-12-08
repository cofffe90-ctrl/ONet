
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
let currentUserId = null;

const personalColors = {
  blue:   { accent: '#7098ed', soft: '#e2eaff' },
  red:    { accent: '#df8585', soft: '#fae8e8' },
  green:  { accent: '#78b995', soft: '#e3f3e9' },
  purple: { accent: '#a18bd5', soft: '#eee8fa' },
  pink:   { accent: '#d98db5', soft: '#f8e7f0' },
  orange: { accent: '#e5a078', soft: '#faeee5' },
  teal:   { accent: '#68b7b2', soft: '#e1f3f1' },
  yellow: { accent: '#d6b65f', soft: '#f7f1dc' }
};

const dailyColors = [
  '#86a9e8', '#d99a9a', '#83b99b', '#a994d2',
  '#d79bb9', '#dfa47d', '#77b9b4', '#d2b66e',
  '#91afd0', '#b5a0d6', '#91bcae', '#e0a6a0'
];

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
  $('strength-label').textContent = !value ? 'Надёжность пароля' :
    score < 2 ? 'Слабый пароль' :
    score < 4 ? 'Средний пароль' : 'Надёжный пароль';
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

/* Профиль */

async function loadProfile(session, fallbackId) {
  currentUserId = session.user.id;

  const { data, error } = await client
    .from('profiles')
    .select('short_id, username')
    .eq('user_id', currentUserId)
    .maybeSingle();

  if (error) console.error('Profile loading error:', error);

  const username = data?.username || 'Пользователь';
  $('profile-id').textContent = data?.short_id || fallbackId || '----';
  $('profile-name').textContent = username;
  $('nickname-input').value = username;
}

async function saveNickname() {
  const button = $('save-nickname');
  const message = $('nickname-message');
  const username = $('nickname-input').value.trim();

  message.textContent = '';
  message.classList.remove('success');

  if (!username) {
    message.textContent = 'Введи имя.';
    return;
  }

  if (username.length > 24) {
    message.textContent = 'Имя должно быть не длиннее 24 символов.';
    return;
  }

  if (!currentUserId) {
    message.textContent = 'Не удалось определить аккаунт. Войди снова.';
    return;
  }

  button.disabled = true;
  button.textContent = 'Сохраняю…';

  const { error } = await client
    .from('profiles')
    .update({ username })
    .eq('user_id', currentUserId);

  button.disabled = false;
  button.textContent = 'Сохранить';

  if (error) {
    console.error('Nickname update error:', error);
    message.textContent = 'Не удалось сохранить имя. Проверь подключение.';
    return;
  }

  $('profile-name').textContent = username;
  message.textContent = 'Имя сохранено!';
  message.classList.add('success');
}

async function openMain(session, shortId) {
  const { error } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token
  });

  if (error) throw error;

  await loadProfile(session, shortId);
  $('auth-screen').classList.add('hidden');
  $('main-screen').classList.remove('hidden');
  showPage('chats');
}

/* Переключение разделов */

function showPage(page) {
  const chats = page === 'chats';

  $('chats-page').classList.toggle('hidden', !chats);
  $('profile-page').classList.toggle('hidden', chats);
  $('chats-tab').classList.toggle('active', chats);
  $('profile-tab').classList.toggle('active', !chats);
  $('page-title').textContent = chats ? 'Чаты' : 'Профиль';
}

/* Темы оформления */

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function getDailyColor() {
  const today = getTodayKey();
  let saved = JSON.parse(localStorage.getItem('onet-daily-color') || 'null');

  if (!saved || saved.date !== today) {
    const previous = saved?.color;
    const available = dailyColors.filter(color => color !== previous);
    const color = available[Math.floor(Math.random() * available.length)];
    saved = { date: today, color };
    localStorage.setItem('onet-daily-color', JSON.stringify(saved));
  }

  return saved.color;
}

function updateThemeChecks(theme) {
  ['winter', 'day', 'personal', 'dark'].forEach(name => {
    $(`theme-${name}`).classList.toggle('selected', theme === name);
  });

  $('personal-palette').classList.toggle('hidden', theme !== 'personal');

  document.querySelectorAll('.palette-color').forEach(button => {
    button.classList.toggle(
      'selected',
      button.dataset.color === localStorage.getItem('onet-personal-color')
    );
  });
}

function applyTheme() {
  const theme = localStorage.getItem('onet-theme') || 'personal';
  const body = document.body;

  body.classList.remove('theme-dark', 'theme-winter');
  body.style.removeProperty('--accent');
  body.style.removeProperty('--accent-soft');

  if (theme === 'dark') {
    body.classList.add('theme-dark');
  } else if (theme === 'winter') {
    body.classList.add('theme-winter');
  } else if (theme === 'day') {
    body.style.setProperty('--accent', getDailyColor());
    body.style.setProperty('--accent-soft', '#edf2fc');
  } else {
    const colorName = localStorage.getItem('onet-personal-color') || 'blue';
    const colors = personalColors[colorName] || personalColors.blue;
    body.style.setProperty('--accent', colors.accent);
    body.style.setProperty('--accent-soft', colors.soft);
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.content = theme === 'dark' ? '#202124' :
      theme === 'winter' ? '#f5faff' :
      theme === 'day' ? getDailyColor() :
      (personalColors[localStorage.getItem('onet-personal-color') || 'blue'] || personalColors.blue).accent;
  }

  updateThemeChecks(theme);
  createSnowflakes(theme === 'winter');
}

function setTheme(theme) {
  localStorage.setItem('onet-theme', theme);
  applyTheme();
}

function createSnowflakes(enabled) {
  const layer = $('snow-layer');
  layer.innerHTML = '';

  if (!enabled) return;

  for (let i = 0; i < 26; i++) {
    const snow = document.createElement('span');
    snow.className = 'snowflake';
    snow.textContent = Math.random() > 0.5 ? '❄' : '✧';
    snow.style.left = `${Math.random() * 100}%`;
    snow.style.animationDuration = `${7 + Math.random() * 12}s`;
    snow.style.animationDelay = `${-Math.random() * 18}s`;
    snow.style.fontSize = `${8 + Math.random() * 10}px`;
    layer.appendChild(snow);
  }
}

function scheduleDailyThemeChange() {
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 100);
  const delay = nextMidnight.getTime() - now.getTime();

  setTimeout(() => {
    if (localStorage.getItem('onet-theme') === 'day') applyTheme();
    scheduleDailyThemeChange();
  }, delay);
}

/* Кнопки */

$('chats-tab').addEventListener('click', () => showPage('chats'));
$('profile-tab').addEventListener('click', () => showPage('profile'));

$('register-tab').addEventListener('click', () => setMode('register'));
$('login-tab').addEventListener('click', () => setMode('login'));
$('password').addEventListener('input', updateStrength);
$('save-nickname').addEventListener('click', saveNickname);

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

$('theme-winter').addEventListener('click', () => setTheme('winter'));
$('theme-day').addEventListener('click', () => setTheme('day'));
$('theme-personal').addEventListener('click', () => setTheme('personal'));
$('theme-dark').addEventListener('click', () => setTheme('dark'));

document.querySelectorAll('.palette-color').forEach(button => {
  button.addEventListener('click', () => {
    localStorage.setItem('onet-personal-color', button.dataset.color);
    localStorage.setItem('onet-theme', 'personal');
    applyTheme();
  });
});

$('new-chat-button').addEventListener('click', () => {
  alert('Создание чатов подключим следующим этапом.');
});

$('logout-button').addEventListener('click', async () => {
  await client.auth.signOut();
  currentUserId = null;
  $('main-screen').classList.add('hidden');
  $('auth-screen').classList.remove('hidden');
  $('password').value = '';
  setMode('login');
});

/* Запуск */

(async function init() {
  if (!localStorage.getItem('onet-theme')) {
    localStorage.setItem('onet-theme', 'personal');
  }
  if (!localStorage.getItem('onet-personal-color')) {
    localStorage.setItem('onet-personal-color', 'blue');
  }

  applyTheme();
  scheduleDailyThemeChange();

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
