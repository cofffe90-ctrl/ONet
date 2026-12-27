// ONet: registration and login through the deployed Supabase Edge Function.
(() => {
  const URL = 'https://bshjphnzwyjywvbxiubl.supabase.co';
  const KEY = 'sb_publishable_NV7kwRXuF6oS92O1ITqRzA_N3CjpROu';

  // Один Supabase-клиент для авторизации и приложения: отдельные клиенты
  // могли одновременно перезаписывать одну и ту же сохранённую сессию.
  const client = window.onetSupabaseClient || window.supabase.createClient(URL, KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  });
  window.onetSupabaseClient = client;

  const $ = id => document.getElementById(id);
  const form = $('auth-form');

  if (!form) return;

  let mode = 'login';

  function setMode(next) {
    mode = next;

    $('auth-login-tab').classList.toggle('active', mode === 'login');
    $('auth-register-tab').classList.toggle('active', mode === 'register');

    $('suggest-id').style.display = mode === 'register' ? 'block' : 'none';
    $('password-meter-wrap').style.display = mode === 'register' ? 'block' : 'none';

    $('auth-submit').textContent =
      mode === 'register' ? 'Создать аккаунт' : 'Войти в аккаунт';

    $('auth-password').autocomplete =
      mode === 'register' ? 'new-password' : 'current-password';

    $('auth-password').placeholder =
      mode === 'register' ? 'Придумайте пароль' : 'Введите пароль';

    $('auth-error').textContent = '';
  }

  $('auth-login-tab').addEventListener('click', () => setMode('login'));
  $('auth-register-tab').addEventListener('click', () => setMode('register'));

  function score(p) {
    if (!p) return 0;

    let s = Math.min(p.length / 16, 1) * 55;

    s += [
      /[a-zа-я]/i.test(p),
      /[A-ZА-Я]/.test(p),
      /\d/.test(p),
      /[^\p{L}\p{N}]/u.test(p)
    ].filter(Boolean).length * 6.25;

    s += Math.min(new Set(p).size / p.length, 1) * 20;

    if (
      /^(123456|12345678|password|qwerty|111111|000000)/i.test(p) ||
      /(.)\1{3,}/.test(p)
    ) {
      s *= .35;
    }

    return Math.max(0, Math.min(100, Math.round(s)));
  }

  $('auth-password').addEventListener('input', () => {
    const value = $('auth-password').value;
    const n = score(value);

    const color =
      n < 35 ? '#df5555' :
      n < 60 ? '#e19a35' :
      n < 82 ? '#a4a83b' :
      '#239d68';

    $('password-meter-fill').style.width = n + '%';
    $('password-meter-fill').style.background = color;
    $('password-meter-label').style.color = color;

    $('password-meter-label').textContent =
      !value ? 'Не задан' :
      n < 35 ? 'Слабый' :
      n < 60 ? 'Средний' :
      n < 82 ? 'Хороший' :
      'Надёжный';
  });

  async function callAuth(body) {
    const response = await fetch(URL + '/functions/v1/onet-auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': KEY,
        'Authorization': 'Bearer ' + KEY
      },
      body: JSON.stringify(body)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.error) {
      throw new Error(data.error || 'Не удалось выполнить запрос');
    }

    return data;
  }

  $('auth-id').addEventListener('input', () => {
    $('auth-id').value = $('auth-id').value.replace(/\D/g, '').slice(0, 4);
  });

  $('suggest-id').addEventListener('click', async () => {
    const button = $('suggest-id');

    button.disabled = true;
    button.textContent = 'Подбираем…';
    $('auth-error').textContent = '';

    try {
      const result = await callAuth({ action: 'pick-id' });
      $('auth-id').value = result.short_id;
    } catch (e) {
      $('auth-error').textContent = e.message;
    } finally {
      button.disabled = false;
      button.textContent = '↻ Подобрать свободный ID';
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const id = $('auth-id').value.trim();
    const password = $('auth-password').value;
    const button = $('auth-submit');

    $('auth-error').textContent = '';

    if (!/^\d{4}$/.test(id)) {
      return $('auth-error').textContent =
        'ID должен состоять ровно из четырёх цифр.';
    }

    if (password.length < 8 || password.length > 128) {
      return $('auth-error').textContent =
        'Пароль должен содержать от 8 до 128 символов.';
    }

    if (mode === 'register' && score(password) < 60) {
      return $('auth-error').textContent =
        'Придумайте более надёжный пароль.';
    }

    button.disabled = true;
    button.textContent =
      mode === 'register' ? 'Создаём аккаунт…' : 'Входим…';

    try {
      let logged;

      if (mode === 'register') {
        const created = await callAuth({
          action: 'register',
          short_id: id,
          password
        });

        logged = await callAuth({
          action: 'login',
          short_id: created.short_id,
          password
        });
      } else {
        logged = await callAuth({
          action: 'login',
          short_id: id,
          password
        });
      }

      const session = logged.session;

      if (!session?.access_token || !session?.refresh_token) {
        throw new Error('Сервер не вернул сессию.');
      }

      const { error } = await client.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token
      });

      if (error) throw error;

      const profile = {
        id: logged.short_id || id,
        name: 'Пользователь',
        user_id: session.user?.id
      };

      localStorage.setItem('airnet_profile_v1', JSON.stringify(profile));
      localStorage.setItem('onet_authenticated', '1');

      location.reload();
    } catch (e) {
      $('auth-error').textContent = e.message || 'Ошибка авторизации.';
    } finally {
      button.disabled = false;
      button.textContent =
        mode === 'register' ? 'Создать аккаунт' : 'Войти в аккаунт';
    }
  });

  setMode('login');
})();
