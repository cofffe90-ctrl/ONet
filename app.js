
const SUPABASE_URL = 'https://bshjphnzwyjywvbxiubl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_NV7kwRXuF6oS92O1ITqRzA_N3CjpROu';

if (typeof supabase === 'undefined') {
  console.error('❌ Supabase не загружен!');
}
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let myProfile = JSON.parse(localStorage.getItem('airnet_profile_v1'));
let currentChatId = 'global';
let lastMessageId = 0;
let statusInterval = null;

// ================= PUSH-УВЕДОМЛЕНИЯ =================
const ONET_VAPID_PUBLIC_KEY = 'BNKBVDxShIFwihOw7kyN-g8O154cURaXroaAUSuPbnXEYosocOWd9bDdS__If46vyI3ln8a9Ls5BEq25m0LYiFQ';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(char => char.charCodeAt(0)));
}

async function updateNotificationCheckbox() {
  const checkbox = document.getElementById('check-notify');
  if (!checkbox || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    checkbox.classList.toggle('active', !!subscription);
  } catch (error) {
    console.warn('Проверка Push-подписки:', error);
  }
}

window.enableNotifications = async function() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    alert('Этот браузер не поддерживает Push-уведомления. На iPhone открой ONet с иконки на экране «Домой».');
    return;
  }

  try {
    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    const session = sessionData?.session;
    if (sessionError || !session?.access_token) {
      alert('Не удалось получить сессию ONet. Выйди из аккаунта и войди снова.');
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      alert('Разрешение на уведомления не выдано. Разреши уведомления для ONet в настройках браузера.');
      await updateNotificationCheckbox();
      return;
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(ONET_VAPID_PUBLIC_KEY)
      });
    }

    const { data: userData, error: userError } = await db.auth.getUser();
    if (userError || !userData?.user?.id) throw new Error('Не удалось определить пользователя Supabase.');

    const subscriptionJson = subscription.toJSON();
    const { data: existing, error: lookupError } = await db
      .from('push_subscriptions')
      .select('id')
      .eq('endpoint', subscription.endpoint)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (!existing) {
      const { error: insertError } = await db.from('push_subscriptions').insert([{
        user_id: userData.user.id,
        endpoint: subscription.endpoint,
        subscription: subscriptionJson
      }]);
      if (insertError) throw insertError;
    }

    const checkbox = document.getElementById('check-notify');
    if (checkbox) checkbox.classList.add('active');
    alert('Уведомления включены! Теперь можно получать Push-уведомления.');
  } catch (error) {
    console.error('Включение уведомлений:', error);
    alert('Не удалось включить уведомления: ' + (error.message || error));
  }
};

async function sendPushNotification(message) {
  // В общий чат Push не отправляем: у него нет одного конкретного получателя.
  if (!message?.chat_id || String(message.sender_id) !== String(myProfile?.id)) return;
  try {
    const { data, error } = await db.auth.getSession();
    const token = data?.session?.access_token;
    if (error || !token) return;

    const response = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'apikey': SUPABASE_ANON_KEY
      },
      body: JSON.stringify({ message_id: message.id })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.warn('Push отправка не удалась:', response.status, detail);
    }
  } catch (error) {
    // Push не должен мешать обычной отправке сообщения.
    console.warn('Push отправка:', error);
  }
}

// ================= ОФОРМЛЕНИЕ ONet =================
const PERSONAL_PALETTE = (() => {
  const colors = [];
  const hues = [0, 18, 36, 54, 72, 90, 108, 126, 144, 162, 180, 198, 216, 234, 252, 270, 288, 306, 324, 342];
  // First row is grayscale; following rows form the broad hue/value matrix.
  for (let col = 0; col < 12; col++) colors.push(`hsl(0 0% ${100 - col * 8.7}%)`);
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 12; col++) {
      const hue = hues[Math.round(col * (hues.length - 1) / 11)];
      const light = 94 - row * 9.4;
      const sat = Math.min(92, 52 + row * 4.5);
      colors.push(`hsl(${hue} ${sat}% ${Math.max(10, light)}%)`);
    }
  }
  return colors;
})();
function setThemeChecks(theme) {
  ['winter','day','personal','dark'].forEach(name => {
    const el = document.getElementById('check-' + name);
    if (el) el.classList.toggle('active', name === theme);
  });
}
function applyAccent(color) {
  const root = document.documentElement;
  root.style.setProperty('--accent', color);
  root.style.setProperty('--accent-light', `color-mix(in srgb, ${color} 15%, transparent)`);
}
window.applyTheme = function(theme, customColor) {
  document.body.classList.remove('dark-theme');
  document.querySelectorAll('.snowflake').forEach(el => el.remove());
  if (theme === 'winter') {
    applyAccent('#9bcfe8');
    startSnow(28);
  } else if (theme === 'day') {
    const colors = ['#e9a23b','#df7185','#72a6df','#65b98b','#b18bd2','#d49b6a'];
    const dayIndex = Math.floor(Date.now() / 86400000) % colors.length;
    applyAccent(colors[dayIndex]);
  } else if (theme === 'personal') {
    const color = customColor || localStorage.getItem('airnet_custom_color') || '#3498db';
    applyAccent(color);
    localStorage.setItem('airnet_custom_color', color);
  } else if (theme === 'dark') {
    document.body.classList.add('dark-theme');
  }
  setThemeChecks(theme);
  localStorage.setItem('airnet_theme', theme);
};
window.startSnow = function(count) {
  for (let i = 0; i < count; i++) {
    const flake = document.createElement('span');
    flake.className = 'snowflake';
    flake.textContent = '❄';
    flake.style.left = (Math.random() * 100) + 'vw';
    flake.style.fontSize = (9 + Math.random() * 8) + 'px';
    flake.style.animationDuration = (10 + Math.random() * 9) + 's';
    // Positive delay: every flake begins above the screen and falls into view.
    flake.style.animationDelay = (Math.random() * 12) + 's';
    flake.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
    flake.style.setProperty('--drift', (Math.random() * 50 - 25) + 'px');
    document.body.appendChild(flake);
  }
};
window.setTheme = function(theme) {
  if (theme === 'personal') {
    const modal = document.getElementById('personal-theme-modal');
    const preview = document.getElementById('personal-color-preview');
    const color = localStorage.getItem('airnet_custom_color') || '#3498db';
    if (preview) preview.style.background = color;
    if (modal) modal.classList.add('show');
    return;
  }
  applyTheme(theme);
};
window.openColorPicker = function() {
  const modal = document.getElementById('color-picker-modal');
  const grid = document.getElementById('palette-grid');
  if (!modal || !grid) return;
  const selected = localStorage.getItem('airnet_custom_color') || '#3498db';
  grid.innerHTML = '';
  const currentColor = document.getElementById('picker-current-color');
  if (currentColor) currentColor.style.background = selected;
  PERSONAL_PALETTE.forEach(color => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-swatch' + (color.toLowerCase() === selected.toLowerCase() ? ' selected' : '');
    button.style.setProperty('--swatch', color);
    button.setAttribute('aria-label', 'Выбрать цвет ' + color);
    button.title = color;
    button.addEventListener('click', () => {
      localStorage.setItem('airnet_custom_color', color);
      applyTheme('personal', color);
      const preview = document.getElementById('personal-color-preview');
      if (preview) preview.style.background = color;
      const current = document.getElementById('picker-current-color');
      if (current) current.style.background = color;
      grid.querySelectorAll('.palette-swatch').forEach(item => item.classList.remove('selected'));
      button.classList.add('selected');
    });
    grid.appendChild(button);
  });
  modal.classList.add('show');
};
window.closeColorPicker = function() {
  const modal = document.getElementById('color-picker-modal');
  if (modal) modal.classList.remove('show');
};
window.closePersonalTheme = function() {
  const modal = document.getElementById('personal-theme-modal');
  if (modal) modal.classList.remove('show');
};
(function initTheme() {
  const theme = localStorage.getItem('airnet_theme') || 'personal';
  applyTheme(theme, localStorage.getItem('airnet_custom_color') || '#3498db');
})();

// ================= ПРОФИЛЬ =================
async function initProfile() {
  if (!myProfile || !localStorage.getItem('onet_authenticated')) throw new Error('Требуется вход в ONet');
  const idEl = document.getElementById('profile-id');
  const nameEl = document.getElementById('profile-display-name');
  const nameInput = document.getElementById('profile-name-input');
  if (idEl) idEl.innerText = myProfile.id;
  if (nameEl) nameEl.innerText = myProfile.name;
  if (nameInput) nameInput.value = myProfile.name;

  const themeSection = document.querySelector('.theme-section');
  if (themeSection && !document.getElementById('notify-item')) {
    const notifyItem = document.createElement('div');
    notifyItem.id = 'notify-item';
    notifyItem.className = 'theme-item';
    notifyItem.onclick = window.enableNotifications;
    notifyItem.innerHTML = `<span>Включить уведомления</span><div class="theme-checkbox" id="check-notify"></div>`;
    const notifyHeading = document.createElement('h3');
    notifyHeading.textContent = 'Уведомления';
    themeSection.appendChild(notifyHeading);
    themeSection.appendChild(notifyItem);
    updateNotificationCheckbox();
  }

  try {
    const { data: authData } = await db.auth.getUser();
    if (authData?.user?.id) myProfile.user_id = authData.user.id;
    const { data: profile } = await db.from('profiles').select('username').eq('user_id', myProfile.user_id).maybeSingle();
    if (profile?.username) {
      myProfile.name = profile.username;
      localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
      if (nameEl) nameEl.innerText = profile.username;
      if (nameInput) nameInput.value = profile.username;
    }
  } catch (e) { console.error('Загрузка профиля:', e); }
  setInterval(updateLastSeen, 30000);
  updateLastSeen();
}

async function updateLastSeen() {
  if (!myProfile) return;
  try {
    // last_seen is updated by the server-side presence workflow.
  } catch (e) { console.error('updateLastSeen:', e); }
}

const saveNameBtn = document.getElementById('save-name-btn');
if (saveNameBtn) {
  saveNameBtn.addEventListener('click', async () => {
    const input = document.getElementById('profile-name-input');
    if (!input) return;
    const newName = input.value.trim();
    if (!newName) return;
    myProfile.name = newName;
    localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    const nameEl = document.getElementById('profile-display-name');
    if (nameEl) nameEl.innerText = newName;
    try {
      const { data: authData } = await db.auth.getUser();
      if (authData?.user?.id) {
        const { error } = await db.from('profiles').update({ username: newName }).eq('user_id', authData.user.id);
        if (error) throw error;
      }
    } catch (e) { console.error('сохранение имени:', e); }
    alert('Имя сохранено!');
    if (currentChatId) loadMessages();
  });
}

// ================= НАВИГАЦИЯ =================
window.switchTab = function(tab) {
  const chats = document.getElementById('screen-chats');
  const profile = document.getElementById('screen-profile');
  const room = document.getElementById('screen-chat-room');
  const target = tab === 'chats' ? chats : profile;
  const other = tab === 'chats' ? profile : chats;
  if (tab === 'chats') loadChatList();
  room.classList.remove('active');
  target.classList.remove('enter-from-left','enter-from-right');
  target.classList.add('active', tab === 'chats' ? 'enter-from-left' : 'enter-from-right');
  other.classList.remove('active');
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  const nav = document.getElementById(tab === 'chats' ? 'nav-chats' : 'nav-profile');
  if (nav) nav.classList.add('active');
  window.setTimeout(() => target.classList.remove('enter-from-left','enter-from-right'), 360);
};

window.openGlobalChat = async function() {
  currentChatId = 'global';
  const title = document.getElementById('chat-title-name');
  if (title) title.innerText = 'Общий чат';
  const status = document.getElementById('chat-status');
  if (status) status.innerText = '';
  document.getElementById('screen-chats').classList.remove('active');
  document.getElementById('screen-chat-room').classList.add('active');
  await markChatAsRead('global');
  await loadMessages();
};

window.openPersonalChat = async function(chatId, partnerName, partnerId) {
  currentChatId = chatId;
  const title = document.getElementById('chat-title-name');
  if (title) title.innerText = partnerName;
  document.getElementById('screen-chats').classList.remove('active');
  document.getElementById('screen-chat-room').classList.add('active');
  await markChatAsRead(chatId);
  await loadMessages();
  updateChatStatus(partnerId);
  clearInterval(statusInterval);
  statusInterval = setInterval(() => updateChatStatus(partnerId), 30000);
};

async function updateChatStatus(partnerId) {
  if (!partnerId) return;
  try {
    const { data } = await db.from('profiles').select('last_seen').eq('short_id', partnerId).single();
    const statusEl = document.getElementById('chat-status');
    if (!statusEl) return;
    if (data && data.last_seen) {
      const lastSeen = new Date(data.last_seen);
      const diffMin = Math.floor((new Date() - lastSeen) / 60000);
      let statusText = '';
      if (diffMin < 1) statusText = 'в сети';
      else if (diffMin < 60) statusText = `был(а) ${diffMin} мин. назад`;
      else if (diffMin < 1440) statusText = `был(а) ${Math.floor(diffMin / 60)} ч. назад`;
      else statusText = 'был(а) давно';
      statusEl.innerText = statusText;
    }
  } catch (e) { console.error('updateChatStatus:', e); }
}

// ================= СПИСОК ЧАТОВ =================
async function loadChatList() {
  const container = document.getElementById('chat-list-container');
  if (!container || !myProfile) return;

  if (!document.getElementById('global-chat-item')) {
    container.insertAdjacentHTML('afterbegin', `
      <div class="chat-item" id="global-chat-item" onclick="openGlobalChat()">
        <div class="chat-avatar">💬</div>
        <div class="chat-info">
          <div class="chat-name">Общий чат</div>
          <div class="chat-preview">Кликни, чтобы открыть</div>
        </div>
        <div class="unread-badge" id="badge-global" style="display:none">!</div>
      </div>`);
  }

  try {
    const { data, error } = await db.from('chats').select('*')
      .or(`user1_id.eq.${myProfile.id},user2_id.eq.${myProfile.id}`);
    if (error) throw error;
    const chats = data || [];
    const activeIds = new Set(chats.map(chat => String(chat.id)));

    // Удаляем из интерфейса чаты, которых больше нет в базе.
    container.querySelectorAll('[data-chat-id]').forEach(el => {
      if (!activeIds.has(String(el.dataset.chatId))) el.remove();
    });

    for (const chat of chats) {
      const partnerId = chat.user1_id === myProfile.id ? chat.user2_id : chat.user1_id;
      const { data: partnerProfile, error: profileError } = await db.from('profiles')
        .select('username').eq('short_id', partnerId).maybeSingle();
      const partnerName = partnerProfile?.username || partnerId;
      let chatEl = container.querySelector(`[data-chat-id="${chat.id}"]`);

      if (!chatEl) {
        chatEl = document.createElement('div');
        chatEl.className = 'chat-item swipeable';
        chatEl.dataset.chatId = chat.id;
        chatEl.innerHTML = `
          <div class="swipe-delete-bg">Удалить</div>
          <div class="chat-content">
            <div class="chat-avatar">👤</div>
            <div class="chat-info">
              <div class="chat-name"></div>
              <div class="chat-preview">ID: ${partnerId}</div>
            </div>
            <div class="unread-badge" id="badge-${chat.id}" style="display:none">!</div>
          </div>`;
        chatEl.querySelector('.chat-content').addEventListener('click', () =>
          openPersonalChat(chat.id, partnerName, partnerId));
        setupSwipeToDelete(chatEl, chat.id, container);
        container.appendChild(chatEl);
      }
      const nameEl = chatEl.querySelector('.chat-name');
      if (nameEl) nameEl.textContent = partnerName;
      const previewEl = chatEl.querySelector('.chat-preview');
      if (previewEl) previewEl.textContent = `ID: ${partnerId}`;
      await checkUnread(chat.id);
    }
    await checkUnread('global');
  } catch (e) {
    console.error('loadChatList:', e);
  }
}

async function checkUnread(chatId) {
  try {
    let query = db.from('messages').select('id').order('id', { ascending: false }).limit(1);
    if (chatId === 'global') query = query.is('chat_id', null);
    else query = query.eq('chat_id', chatId);
    const { data } = await query;
    if (data && data.length > 0) {
      const lastMsgId = data[0].id;
      const lastReadId = parseInt(localStorage.getItem(`last_read_id_${chatId}`) || 0);
      const badge = document.getElementById(`badge-${chatId}`);
      if (badge) badge.style.display = lastMsgId > lastReadId ? 'flex' : 'none';
    } else {
      const badge = document.getElementById(`badge-${chatId}`);
      if (badge) badge.style.display = 'none';
    }
  } catch (e) { console.error('checkUnread:', e); }
}

function showUnreadBadge(chatId) {
  const badge = document.getElementById(`badge-${chatId}`);
  if (badge && badge.style.display === 'none') badge.style.display = 'flex';
}

async function markChatAsRead(chatId) {
  try {
    let query = db.from('messages').select('id').order('id', { ascending: false }).limit(1);
    if (chatId === 'global') query = query.is('chat_id', null);
    else query = query.eq('chat_id', chatId);
    const { data } = await query;
    if (data && data.length > 0) {
      localStorage.setItem(`last_read_id_${chatId}`, data[0].id);
    }
    const badge = document.getElementById(`badge-${chatId}`);
    if (badge) badge.style.display = 'none';
  } catch (e) { console.error('markChatAsRead:', e); }
}

// ================= СВАЙП ДЛЯ УДАЛЕНИЯ =================
function setupSwipeToDelete(el, chatId, container) {
  let startX = 0, currentX = 0, isDragging = false, hasMoved = false;
  const content = el.querySelector('.chat-content');
  if (!content) return;
  el.addEventListener('touchstart', (e) => {
    if (e.touches[0].clientX < window.innerWidth * 0.7) return;
    startX = e.touches[0].clientX;
    currentX = startX;
    isDragging = true;
    hasMoved = false;
    content.style.transition = 'none';
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!isDragging) return;
    currentX = e.touches[0].clientX;
    const deltaX = currentX - startX;
    if (Math.abs(deltaX) > 5) hasMoved = true;
    if (deltaX < 0) content.style.transform = `translateX(${Math.max(deltaX, -window.innerWidth)}px)`;
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (!isDragging) return;
    isDragging = false;
    content.style.transition = 'transform 0.2s ease';
    const deltaX = currentX - startX;
    if (!hasMoved) { content.style.transform = 'translateX(0)'; return; }
    if (deltaX < -window.innerWidth * 0.5) {
      content.style.transform = 'translateX(-100%)';
      setTimeout(async () => {
        el.classList.add('removing');
        setTimeout(async () => {
          try {
            const { error } = await db.from('chats').delete().eq('id', chatId);
            if (error) throw error;
            el.remove();
          } catch (e) { console.error('delete chat:', e); content.style.transform = 'translateX(0)'; alert('Не удалось удалить чат: ' + e.message); }
        }, 300);
      }, 200);
    } else {
      content.style.transform = 'translateX(0)';
    }
    startX = 0; currentX = 0; hasMoved = false;
  });
}

// ================= МОДАЛЬНОЕ ОКНО =================
const modal = document.getElementById('new-chat-modal');
const newChatBtn = document.getElementById('new-chat-btn');
if (newChatBtn) {
  newChatBtn.addEventListener('click', () => { if (modal) modal.classList.add('show'); });
}
window.closeModal = function() {
  if (modal) modal.classList.remove('show');
  const input = document.getElementById('search-id-input');
  if (input) input.value = '';
};

window.createNewChat = async function() {
  const input = document.getElementById('search-id-input');
  if (!input || !myProfile) return;
  const targetId = input.value.trim();
  if (!/^\d{4}$/.test(targetId)) { alert('Введите ID из четырёх цифр.'); return; }
  if (targetId === String(myProfile.id)) { alert('Это ваш собственный ID.'); return; }
  try {
    // short_id is the public four-digit ONet ID; user_id is the Supabase UUID.
    const { data: profile, error: profileError } = await db.from('profiles')
      .select('user_id, short_id, username')
      .eq('short_id', targetId)
      .maybeSingle();
    if (profileError) {
      console.error('Поиск профиля:', profileError);
      alert('Не удалось проверить профиль: ' + profileError.message + '. Проверьте права SELECT для profiles в Supabase.');
      return;
    }
    if (!profile) { alert('Профиль с таким ID не найден. Проверьте ID и доступ к таблице profiles.'); return; }

    const { data: existing, error: existingError } = await db.from('chats').select('*')
      .or(`and(user1_id.eq.${myProfile.id},user2_id.eq.${targetId}),and(user1_id.eq.${targetId},user2_id.eq.${myProfile.id})`)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      closeModal();
      await loadChatList();
      await openPersonalChat(existing.id, profile.username || targetId, targetId);
      return;
    }

    const { data: newChat, error: chatError } = await db.from('chats')
      .insert([{ user1_id: String(myProfile.id), user2_id: targetId }])
      .select().single();
    if (chatError) throw chatError;

    // System message is optional; the chat itself must not fail if messages table is not ready.
    const { error: systemMessageError } = await db.from('messages').insert([{
      username: 'Система',
      content: `Пользователь ${myProfile.name} создал чат с ${profile.username || targetId}`,
      chat_id: newChat.id,
      sender_id: 'system'
    }]);
    if (systemMessageError) console.warn('Системное сообщение не добавлено:', systemMessageError.message);

    closeModal();
    await loadChatList();
    await openPersonalChat(newChat.id, profile.username || targetId, targetId);
  } catch (e) {
    console.error('createNewChat:', e);
    alert('Ошибка создания чата: ' + (e.message || e));
  }
};

// ================= СООБЩЕНИЯ =================
const messagesDiv = document.getElementById('messages');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const chatTitleCount = document.getElementById('chat-title-count');
let replyTo = null;
let messageCount = 0;

function getPlural(num, forms) {
  let n = Math.abs(num) % 100;
  let n1 = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (n1 > 1 && n1 < 5) return forms[1];
  if (n1 === 1) return forms[0];
  return forms[2];
}
function updateTitle() {
  if (chatTitleCount) chatTitleCount.innerText = `${messageCount} ${getPlural(messageCount, ['сообщение', 'сообщения', 'сообщений'])}`;
}

async function loadMessages() {
  if (!messagesDiv) return;
  messagesDiv.innerHTML = '';
  lastMessageId = 0;
  try {
    let query = db.from('messages').select('*').order('created_at', { ascending: true });
    if (currentChatId === 'global') query = query.is('chat_id', null);
    else query = query.eq('chat_id', currentChatId);
    const { data: messages } = await query;
    if (messages) {
      const { data: profiles } = await db.from('profiles').select('short_id, username');
      const profileMap = {};
      if (profiles) profiles.forEach(p => profileMap[p.short_id] = p.username);
      messageCount = messages.filter(m => m.username !== 'Система').length;
      updateTitle();
      messages.forEach(msg => {
        if (msg.sender_id && profileMap[msg.sender_id]) msg.username = profileMap[msg.sender_id];
        addMessageToScreen(msg);
        if (msg.id > lastMessageId) lastMessageId = msg.id;
      });
    }
  } catch (e) { console.error('loadMessages:', e); }
}

function addMessageToScreen(msg, isNew = false) {
  if (!messagesDiv) return;
  if (document.querySelector(`[data-msg-id="${msg.id}"]`)) return;
  const msgElement = document.createElement('div');
  msgElement.dataset.msgId = msg.id;
  if (msg.username === 'Система') {
    msgElement.classList.add('message', 'system');
    msgElement.innerText = msg.content;
  } else {
    msgElement.classList.add('message');
    if (msg.sender_id === myProfile.id || msg.username === myProfile.name) msgElement.classList.add('own');
    msgElement.addEventListener('touchstart', handleTouchStart, { passive: true });
    msgElement.addEventListener('touchmove', handleTouchMove, { passive: true });
    msgElement.addEventListener('touchend', handleTouchEnd, { passive: true });
    msgElement.addEventListener('dblclick', () => setReply(msg));
    let timeHtml = '';
    if (msg.created_at) {
      const date = new Date(msg.created_at);
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      timeHtml = `<span class="time">${hours}:${minutes}</span>`;
    }
    let replyHtml = msg.reply_text ? `<div class="reply-quote">${msg.reply_text}</div>` : '';
    msgElement.innerHTML = `<div class="sender">${msg.username}</div>${replyHtml}<div>${msg.content}</div>${timeHtml}`;
    if (isNew && msg.username !== myProfile.name) {
      messageCount++;
      updateTitle();
      if (document.hidden) document.title = `(1) Новое сообщение | ONet`;
    }
  }
  messagesDiv.appendChild(msgElement);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

async function sendMessage() {
  if (!messageInput || !myProfile) return;
  const content = messageInput.value.trim();
  if (!content) return;
  let msgData = {
    username: myProfile.name,
    content: content,
    chat_id: currentChatId === 'global' ? null : currentChatId,
    sender_id: myProfile.id
  };
  if (replyTo) {
    msgData.reply_text = `${replyTo.username}: ${replyTo.content.substring(0, 20)}...`;
    cancelReply();
  }
  if (sendBtn) sendBtn.disabled = true;
  try {
    const { error, data } = await db.from('messages').insert([msgData]).select().single();
    if (!error && data) {
      messageInput.value = '';
      messageCount++;
      updateTitle();
      addMessageToScreen(data);
      if (data.id > lastMessageId) lastMessageId = data.id;
      // Отправляем Push только после успешной записи сообщения в базу.
      sendPushNotification(data);
    } else {
      alert('Ошибка отправки: ' + (error ? error.message : 'Неизвестно') + (error && error.message.includes("public.messages") ? '\nВ Supabase ещё не создана таблица messages. Выполните SQL из инструкции.' : ''));
      console.error('sendMessage error:', error);
    }
  } catch (e) {
    console.error('sendMessage:', e);
    alert('Ошибка отправки: ' + e.message);
  }
  if (sendBtn) sendBtn.disabled = false;
}

// ================= ПОДПИСКА =================
let realtimeChannels = [];
let chatListRefreshTimer = null;
function scheduleChatListRefresh() {
  clearTimeout(chatListRefreshTimer);
  chatListRefreshTimer = setTimeout(() => {
    if (myProfile && document.getElementById('screen-chats')?.classList.contains('active')) {
      loadChatList();
    } else if (myProfile) {
      // Даже если пользователь находится в профиле, список синхронизируется,
      // чтобы при возвращении в раздел чатов данные уже были актуальными.
      loadChatList();
    }
  }, 180);
}

function subscribeToNewMessages() {
  try {
    realtimeChannels.forEach(channel => db.removeChannel(channel));
    realtimeChannels = [];

    const messageChannel = db.channel('onet-live-messages')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        const newMsg = payload.new;
        const msgChatId = newMsg.chat_id || 'global';
        const room = document.getElementById('screen-chat-room');
        if (String(msgChatId) === String(currentChatId) && room?.classList.contains('active')) {
          addMessageToScreen(newMsg);
          if (newMsg.id > lastMessageId) lastMessageId = newMsg.id;
          markChatAsRead(msgChatId);
        } else if (newMsg.sender_id !== myProfile.id && newMsg.username !== myProfile.name) {
          showUnreadBadge(msgChatId);
        }
        scheduleChatListRefresh();
      })
      .subscribe(status => console.log('ONet messages realtime:', status));

    const chatChannel = db.channel('onet-live-chats')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chats' }, () => {
        // INSERT добавляет новый чат, DELETE убирает его у обоих участников.
        scheduleChatListRefresh();
      })
      .subscribe(status => console.log('ONet chats realtime:', status));

    realtimeChannels.push(messageChannel, chatChannel);
  } catch (e) { console.error('subscribeToNewMessages:', e); }
}

function startPolling() {
  setInterval(async () => {
    try {
      if (document.getElementById('screen-chats')?.classList.contains('active')) {
        await loadChatList();
      }
      if (document.getElementById('screen-chat-room')?.classList.contains('active')) {
        let query = db.from('messages').select('*').gt('id', lastMessageId).order('created_at', { ascending: true });
        if (currentChatId === 'global') query = query.is('chat_id', null);
        else query = query.eq('chat_id', currentChatId);
        const { data } = await query;
        if (data && data.length > 0) {
          data.forEach(msg => {
            addMessageToScreen(msg);
            if (msg.id > lastMessageId) lastMessageId = msg.id;
          });
        }
      }
    } catch (e) { console.error('polling:', e); }
  }, 3000);
}

// ================= СВАЙП ДЛЯ ОТВЕТА =================
let touchStartX = 0;
let currentSwipeElement = null;
function handleTouchStart(e) {
  touchStartX = e.changedTouches[0].screenX;
  currentSwipeElement = e.target.closest('.message');
  if (currentSwipeElement) currentSwipeElement.style.transition = 'none';
}
function handleTouchMove(e) {
  if (!currentSwipeElement) return;
  const deltaX = e.changedTouches[0].screenX - touchStartX;
  if (deltaX < 0 && deltaX > -80) currentSwipeElement.style.transform = `translateX(${deltaX}px)`;
}
function handleTouchEnd(e) {
  if (!currentSwipeElement) return;
  const deltaX = e.changedTouches[0].screenX - touchStartX;
  currentSwipeElement.style.transition = 'transform 0.2s ease';
  currentSwipeElement.style.transform = 'translateX(0)';
  if (deltaX < -50) {
    const senderEl = currentSwipeElement.querySelector('.sender');
    const sender = senderEl ? senderEl.innerText : 'Кто-то';
    const content = currentSwipeElement.innerText.replace(sender, '').trim();
    setReply({ username: sender, content: content });
  }
  currentSwipeElement = null;
}

function setReply(msg) {
  replyTo = msg;
  const box = document.getElementById('reply-box');
  const nameEl = document.getElementById('reply-name');
  const textEl = document.getElementById('reply-text');
  if (box) box.style.display = 'flex';
  if (nameEl) nameEl.innerText = msg.username;
  if (textEl) textEl.innerText = msg.content;
  if (messageInput) messageInput.focus();
}
window.cancelReply = function() {
  replyTo = null;
  const box = document.getElementById('reply-box');
  if (box) box.style.display = 'none';
};

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) document.title = 'ONet';
});

// ================= ЗАПУСК =================
window.onload = () => {
  if (localStorage.getItem('onet_authenticated') !== '1' || !myProfile) {
    document.getElementById('auth-screen').style.display = 'flex';
    document.getElementById('app').style.display = 'none';
    return;
  }
  document.getElementById('auth-screen').style.display = 'none';
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith('last_read_') && !key.startsWith('last_read_id_')) {
      localStorage.removeItem(key);
    }
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(err => console.log('SW reg failed:', err));
  }

  if (sendBtn) sendBtn.addEventListener('click', sendMessage);
  if (messageInput) {
    messageInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') sendMessage();
    });
  }

  initProfile().then(() => {
    loadChatList();
    document.getElementById('screen-chats').classList.add('active');
    document.getElementById('bottom-nav').style.display = 'flex';
    subscribeToNewMessages();
    startPolling();
  }).catch(err => {
    console.error('initProfile failed:', err);
    loadChatList();
    document.getElementById('screen-chats').classList.add('active');
    document.getElementById('bottom-nav').style.display = 'flex';
    subscribeToNewMessages();
    startPolling();
  });
};
