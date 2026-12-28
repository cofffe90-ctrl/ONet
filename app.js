const SUPABASE_URL = 'https://bshjphnzwyjywvbxiubl.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_NV7kwRXuF6oS92O1ITqRzA_N3CjpROu';

if (typeof supabase === 'undefined') {
  console.error('❌ Supabase не загружен!');
}
// Используем тот же клиент, который auth.js создал для входа.
const db = window.onetSupabaseClient || supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
window.onetSupabaseClient = db;

let myProfile = JSON.parse(localStorage.getItem('airnet_profile_v1'));
let currentChatId = 'global';
let currentPartnerId = null;
let currentPartnerName = '';
let chatLoadSequence = 0;
let lastMessageId = 0;
let statusInterval = null;
let typingChannel = null;
let typingStopTimer = null;
let typingLastSentAt = 0;
let remoteTypingTimer = null;
const photoExchangeStates = new Map();

function showRemoteTyping(isTyping) {
  const statusEl = document.getElementById('chat-status');
  if (!statusEl) return;

  clearTimeout(remoteTypingTimer);
  if (isTyping) {
    statusEl.dataset.typing = 'true';
    statusEl.textContent = 'печатает…';
    statusEl.classList.add('is-typing');
    remoteTypingTimer = setTimeout(() => showRemoteTyping(false), 4200);
  } else {
    statusEl.dataset.typing = 'false';
    statusEl.classList.remove('is-typing');
    if (currentPartnerId && document.getElementById('screen-chat-room')?.classList.contains('active')) {
      updateChatStatus(currentPartnerId);
    } else {
      statusEl.textContent = '';
    }
  }
}

function closeTypingChannel() {
  clearTimeout(typingStopTimer);
  clearTimeout(remoteTypingTimer);
  if (typingChannel) {
    const oldChannel = typingChannel;
    typingChannel = null;
    db.removeChannel(oldChannel);
  }
  const statusEl = document.getElementById('chat-status');
  if (statusEl) {
    statusEl.dataset.typing = 'false';
    statusEl.classList.remove('is-typing');
  }
}

function sendTypingState(isTyping) {
  if (!typingChannel) return;
  typingChannel.send({
    type: 'broadcast',
    event: 'typing',
    payload: { senderId: String(myProfile?.id || ''), typing: Boolean(isTyping) }
  }).catch(error => console.warn('ONet typing broadcast:', error));
}

function handleTypingInput() {
  if (!typingChannel || !messageInput) return;
  const hasText = Boolean(messageInput.value.trim());
  clearTimeout(typingStopTimer);

  if (!hasText) {
    sendTypingState(false);
    return;
  }

  const now = Date.now();
  if (now - typingLastSentAt > 1200) {
    typingLastSentAt = now;
    sendTypingState(true);
  }

  typingStopTimer = setTimeout(() => sendTypingState(false), 2300);
}

function openTypingChannel(chatId) {
  closeTypingChannel();
  if (!chatId || chatId === 'global' || !myProfile?.id) return;

  const channel = db.channel('onet-chat-typing-' + String(chatId));
  channel.on('broadcast', { event: 'typing' }, ({ payload }) => {
    if (!payload || String(payload.senderId) === String(myProfile?.id)) return;
    if (String(currentChatId) !== String(chatId)) return;
    showRemoteTyping(payload.typing === true);
  });
  typingChannel = channel;
  channel.subscribe(status => {
    if (status === 'SUBSCRIBED' && messageInput?.value.trim()) handleTypingInput();
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      console.warn('ONet typing channel:', status);
    }
  });
}

// ================= PUSH-УВЕДОМЛЕНИЯ =================
const ONET_VAPID_PUBLIC_KEY = 'BE36cJfTjSkcQAc8IBTJQ7aaprqQfplC6wnRZLyNpmbyvnQt4JHHPwR4mzFqZ-IKO4f8r-kuQbrFIiyILrTjAJ8';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(char => char.charCodeAt(0)));
}

// Push-обработчики объявлены ниже единым актуальным блоком.

// ================= ОФОРМЛЕНИЕ ONet =================
const PERSONAL_PALETTE = [
  '#e74c3c','#e84393','#9b59b6','#6c5ce7','#3498db','#0984e3',
  '#00a8a8','#00b894','#27ae60','#8eaa36','#d4a017','#e67e22',
  '#795548','#607d8b','#34495e','#ff6b6b','#ff9f43','#f368e0',
  '#686de0','#22a6b3','#badc58','#f9ca24','#7ed6df','#e056fd',
  '#303f9f','#00838f','#558b2f','#ad1457','#5d4037','#455a64',
  '#f1c40f','#16a085','#2c3e50','#c0392b','#8e44ad','#2980b9'
];

function setThemeChecks(theme) {
  ['winter','day','personal','dark'].forEach(name => {
    document.querySelectorAll('#check-' + name).forEach(el => el.classList.toggle('active', name === theme));
  });
}

function applyAccent(color) {
  const root = document.documentElement;
  root.style.setProperty('--accent', color);
  root.style.setProperty('--accent-light', `color-mix(in srgb, ${color} 15%, transparent)`);
}

let pendingCustomColor = localStorage.getItem('airnet_custom_color') || '#B1DD8D';

window.applyTheme = function(theme, customColor) {
  // Save the selected theme before starting snow: the snow loop checks this value.
  localStorage.setItem('airnet_theme', theme);
  document.body.classList.remove('dark-theme');
  if (typeof window.stopSnow === 'function') window.stopSnow();
  else document.querySelectorAll('.snowflake').forEach(el => el.remove());

  if (theme === 'winter') {
    applyAccent('#9bcfe8');
    startSnow(34);
  } else if (theme === 'day') {
    const colors = ['#e9a23b','#df7185','#72a6df','#65b98b','#b18bd2','#d49b6a','#B4A16C','#6FAFA8','#C9AD96','#E3C991'];
    const dayIndex = Math.floor(Date.now() / 86400000) % colors.length;
    applyAccent(colors[dayIndex]);
  } else if (theme === 'personal') {
    const color = customColor || localStorage.getItem('airnet_custom_color') || '#B1DD8D';
    applyAccent(color);
    localStorage.setItem('airnet_custom_color', color);
  } else if (theme === 'dark') {
    document.body.classList.add('dark-theme');
  }

  setThemeChecks(theme);
};

window.startSnow = function(count) {
  const total = Math.max(24, Math.min(42, Number(count) || 34));
  const columnWidth = 100 / total;

  for (let i = 0; i < total; i++) {
    const flake = document.createElement('span');
    flake.className = 'snowflake';
    flake.textContent = '❄';

    const horizontalJitter = (Math.random() - 0.5) * columnWidth * 0.28;
    flake.style.left = `${(i + 0.5) * columnWidth + horizontalJitter}%`;
    flake.style.fontSize = `${9 + Math.random() * 8}px`;
    flake.style.opacity = (0.38 + Math.random() * 0.42).toFixed(2);
    flake.style.setProperty('--drift', `${Math.random() * 34 - 17}px`);

    const duration = 19 + Math.random() * 7;

    // Переставляем вертикальные позиции, чтобы снег не собирался диагональю.
    const verticalSlot = (i * 13) % total;
    const phase = (verticalSlot + Math.random() * 0.55) / total;

    flake.style.setProperty('--flake-opacity', flake.style.opacity);
    flake.style.animationDuration = `${duration}s`;
    flake.style.animationDelay = `${phase * duration}s`;

    document.body.appendChild(flake);
  }
};

window.setTheme = function(theme) {
  if (theme === 'personal') {
    pendingCustomColor = localStorage.getItem('airnet_custom_color') || '#B1DD8D';
    applyTheme('personal', pendingCustomColor);

    const preview = document.getElementById('personal-color-preview');
    if (preview) preview.style.backgroundColor = pendingCustomColor;

    const doneButton = document.querySelector('.personal-theme-done');
    if (doneButton) doneButton.style.backgroundColor = pendingCustomColor;

    const modal = document.getElementById('personal-theme-modal');
    if (modal) modal.classList.add('show');

    setThemeChecks('personal');
    return;
  }

  applyTheme(theme);
  void saveMyProfilePreferences();
};

window.openColorPicker = function() {
  const personalModal = document.getElementById('personal-theme-modal');
  const modal = document.getElementById('color-picker-modal');
  const grid = document.getElementById('palette-grid');

  if (!modal || !grid) return;

  grid.innerHTML = '';

  PERSONAL_PALETTE.forEach(color => {
    const button = document.createElement('button');
    button.type = 'button';

    button.className = 'palette-swatch' +
      (color.toLowerCase() === pendingCustomColor.toLowerCase() ? ' selected' : '');

    button.style.setProperty('--swatch', color);
    button.setAttribute('aria-label', 'Выбрать цвет ' + color);
    button.title = color;

    button.addEventListener('click', () => {
      pendingCustomColor = color;

      grid.querySelectorAll('.palette-swatch').forEach(item => {
        item.classList.remove('selected');
      });

      button.classList.add('selected');

      const preview = document.getElementById('personal-color-preview');
      if (preview) preview.style.backgroundColor = color;

      const doneButton = document.querySelector('.personal-theme-done');
      if (doneButton) doneButton.style.backgroundColor = color;
    });

    grid.appendChild(button);
  });

  if (personalModal) personalModal.classList.remove('show');
  modal.classList.add('show');
};

window.closeColorPicker = function() {
  const modal = document.getElementById('color-picker-modal');
  const personalModal = document.getElementById('personal-theme-modal');

  if (modal) modal.classList.remove('show');
  if (personalModal) personalModal.classList.add('show');
};

window.closePersonalTheme = function() {
  const modal = document.getElementById('personal-theme-modal');
  if (modal) modal.classList.remove('show');

  applyTheme('personal', pendingCustomColor);
  void saveMyProfilePreferences();
};

window.openPrivacySettings = function() {
  const screen = document.getElementById('screen-privacy');
  if (!screen) return;
  screen.classList.remove('enter-from-left', 'enter-from-right');
  screen.classList.add('active');
  document.getElementById('screen-profile')?.classList.remove('active');
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  document.getElementById('nav-profile')?.classList.add('active');
};
window.closePrivacySettings = function() {
  document.getElementById('screen-privacy')?.classList.remove('active');
  document.getElementById('screen-profile')?.classList.add('active');
};
window.openTestingSettings = function() {
  const screen = document.getElementById('screen-testing');
  if (!screen) return;
  screen.classList.remove('enter-from-left', 'enter-from-right');
  screen.classList.add('active');
  document.getElementById('screen-profile')?.classList.remove('active');
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  document.getElementById('nav-profile')?.classList.add('active');
};
window.closeTestingSettings = function() {
  document.getElementById('screen-testing')?.classList.remove('active');
  document.getElementById('screen-profile')?.classList.add('active');
};

window.openAvatarPicker = function() {
  const modal = document.getElementById('avatar-picker-modal');
  const current = myProfile?.avatar_url || '';
  modal?.querySelectorAll('.built-in-avatar').forEach(button => {
    const path = button.dataset.avatarPath || '';
    button.classList.toggle('is-selected', !!path && current.includes(path));
  });
  modal?.classList.add('show');
};
window.closeAvatarPicker = function() {
  document.getElementById('avatar-picker-modal')?.classList.remove('show');
};
window.openAvatarFramePicker = function() {
  const modal = document.getElementById('avatar-frame-picker-modal');
  if (!modal) return;
  const rank = Math.floor(Math.max(0, Number(myProfile?.messenger_seconds) || 0) / 600);
  modal.querySelectorAll('[data-avatar-frame]').forEach(button => {
    const frame = button.dataset.avatarFrame;
    const required = 0;
    const locked = rank < required;
    button.classList.toggle('is-selected', frame === normalizeAvatarFrame(myProfile?.avatar_frame));
    button.classList.toggle('is-locked', locked);
    button.disabled = locked;
    const status = button.querySelector('.avatar-frame-status');
    if (status) status.textContent = locked ? 'Откроется на ' + required + ' ранге' : (frame === normalizeAvatarFrame(myProfile?.avatar_frame) ? 'Выбрана' : 'Доступна');
  });
  modal.classList.add('show');
};
window.closeAvatarFramePicker = function() {
  document.getElementById('avatar-frame-picker-modal')?.classList.remove('show');
};
window.chooseAvatarFrame = async function(frame) {
  const selected = normalizeAvatarFrame(frame);
  const required = 0;
  const rank = Math.floor(Math.max(0, Number(myProfile?.messenger_seconds) || 0) / 600);
  if (rank < required) return;
  try {
    const { data: authData, error: authError } = await db.auth.getUser();
    if (authError || !authData?.user?.id) throw authError || new Error('Войди в ONet заново.');
    const { error } = await db.from('profiles').update({ avatar_frame: selected }).eq('user_id', authData.user.id);
    if (error) throw error;
    myProfile.avatar_frame = selected;
    localStorage.setItem('onet_avatar_frame_v1', selected);
    localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    renderProfileAvatar(myProfile.avatar_url || '');
    document.querySelectorAll('.chat-avatar[data-frame-owner="' + String(myProfile.id) + '"]').forEach(el => applyAvatarFrame(el, selected));
    closeAvatarFramePicker();
    showOnetToast('Рамка обновлена', 'Теперь она отображается в твоём профиле и чатах.');
  } catch (error) {
    console.error('Выбор рамки профиля:', error);
    showOnetToast('Не удалось выбрать рамку', error.message || 'Попробуй ещё раз.');
  }
};
window.openAvatarGallery = function() {
  window.closeAvatarPicker();
  document.getElementById('avatar-file-input')?.click();
};
window.chooseBuiltInAvatar = async function(path) {
  if (!path || !/^\/avatars\/(bunny|dog|jumping-cat|moustache-cat)\.webp$/.test(path)) return;
  try {
    const { data: authData, error: authError } = await db.auth.getUser();
    if (authError || !authData?.user?.id) throw authError || new Error('Войди в аккаунт заново.');
    const avatarUrl = new URL(path, window.location.origin).href;
    const { error } = await db.from('profiles').update({ avatar_url: avatarUrl }).eq('user_id', authData.user.id);
    if (error) throw error;
    myProfile.avatar_url = avatarUrl;
    localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    renderProfileAvatar(avatarUrl);
    window.closeAvatarPicker();
    showOnetToast('Аватар обновлён', 'Выбран встроенный аватар.');
  } catch (error) {
    console.error('Выбор встроенного аватара:', error);
    showOnetToast('Не удалось сменить аватар', error.message || 'Попробуй ещё раз.');
  }
};

function avatarPlaceholderSvg(kind = 'person') {
  if (kind === 'chat') return '<svg class="avatar-placeholder-icon chat-placeholder-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="11.5" r="8.6"/><path d="M7.1 18.5 5.2 21l.2-4.1"/><path d="M8.2 11.5h.01M12 11.5h.01M15.8 11.5h.01" stroke-width="2.2"/></svg>';
  return '<svg class="avatar-placeholder-icon person-placeholder-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="7.7" r="3.5"/><path d="M4.2 20.2c.35-4.1 3.6-6.5 7.8-6.5s7.45 2.4 7.8 6.5c.05.55-.4 1-1 1H5.2c-.6 0-1.05-.45-1-1Z"/></svg>';
}

function normalizeAvatarFrame(frame) {
  return ['orbit', 'leaves_gold'].includes(frame) ? frame : 'orbit';
}
function applyAvatarFrame(element, frame) {
  if (!element) return;
  const selected = normalizeAvatarFrame(frame);
  const isChatAvatar = element.classList.contains('chat-avatar');
  const profileOrbit = element.id === 'profile-avatar-button' ? element.parentElement?.classList.contains('profile-avatar-orbit') ? element.parentElement : null : null;
  if (profileOrbit) {
    profileOrbit.classList.toggle('has-leaves-frame', selected === 'leaves_gold');
    if (selected === 'leaves_gold') {
      profileOrbit.querySelectorAll(':scope > .profile-avatar-orbit-track').forEach(track => track.remove());
    } else if (!profileOrbit.querySelector(':scope > .profile-avatar-orbit-track.orbit-inner')) {
      const inner = document.createElement('div'); inner.className = 'profile-avatar-orbit-track orbit-inner';
      const outer = document.createElement('div'); outer.className = 'profile-avatar-orbit-track orbit-outer';
      profileOrbit.insertBefore(inner, element); profileOrbit.insertBefore(outer, element);
    }
  }
  const alreadyApplied = element.classList.contains('onet-avatar-frame') &&
    element.classList.contains('frame-' + selected) &&
    (selected === 'orbit' && isChatAvatar
      ? !!element.querySelector(':scope > .avatar-frame-orbits > .orbit-inner') && !!element.querySelector(':scope > .avatar-frame-orbits > .orbit-outer')
      : selected === 'leaves_gold'
        ? !!element.querySelector(':scope > .avatar-frame-art')
        : true);
  // Keep existing frame nodes in place: rebuilding them restarts both CSS animations.
  if (alreadyApplied) return;

  element.classList.remove('frame-orbit', 'frame-leaves-green', 'frame-leaves-gold');
  element.classList.add('onet-avatar-frame', 'frame-' + selected);

  element.querySelector(':scope > .avatar-frame-orbits')?.remove();
  element.querySelector(':scope > .avatar-frame-art')?.remove();

  if (selected === 'leaves_gold') {
    const art = document.createElement('span');
    art.className = 'avatar-frame-art';
    art.setAttribute('aria-hidden', 'true');
    const palette = { stem:'#b87519', light:'#ffe29a', dark:'#d99025', vein:'#986016' };
    const leaf = (d, fill, vein) => '<path d="' + d + '" fill="' + fill + '" stroke="' + vein + '" stroke-width="1.5" stroke-linejoin="round"/>';
    const left = [
      leaf('M82 198 C61 196 51 182 55 168 C75 169 88 182 82 198Z',palette.light,palette.vein),
      leaf('M64 184 C44 178 39 161 47 147 C67 155 76 169 64 184Z',palette.dark,palette.vein),
      leaf('M51 159 C29 150 27 132 38 119 C58 133 63 147 51 159Z',palette.light,palette.vein),
      leaf('M43 132 C23 119 26 100 39 89 C56 106 58 120 43 132Z',palette.dark,palette.vein),
      leaf('M49 105 C34 86 43 69 59 63 C70 83 65 96 49 105Z',palette.light,palette.vein)
    ].join('');
    const right = [
      leaf('M138 198 C159 196 169 182 165 168 C145 169 132 182 138 198Z',palette.dark,palette.vein),
      leaf('M156 184 C176 178 181 161 173 147 C153 155 144 169 156 184Z',palette.light,palette.vein),
      leaf('M169 159 C191 150 193 132 182 119 C162 133 157 147 169 159Z',palette.dark,palette.vein),
      leaf('M177 132 C197 119 194 100 181 89 C164 106 162 120 177 132Z',palette.light,palette.vein),
      leaf('M171 105 C186 86 177 69 161 63 C150 83 155 96 171 105Z',palette.dark,palette.vein)
    ].join('');
    art.innerHTML = '<svg viewBox="0 0 220 220" focusable="false" aria-hidden="true"><path d="M108 205 C85 192 63 169 50 145 C38 122 42 101 62 84 M112 205 C135 192 157 169 170 145 C182 122 178 101 158 84" fill="none" stroke="' + palette.stem + '" stroke-width="5" stroke-linecap="round"/>' + left + right + '<path d="M108 201 C86 187 67 166 54 145 M112 201 C134 187 153 166 166 145" fill="none" stroke="' + palette.vein + '" stroke-width="1.4" opacity=".8"/></svg>';
    element.appendChild(art);
  } else if (selected === 'orbit' && element.classList.contains('chat-avatar')) {
    const orbit = document.createElement('span');
    orbit.className = 'avatar-frame-orbits';
    orbit.setAttribute('aria-hidden', 'true');
    orbit.innerHTML = '<i class="profile-avatar-orbit-track orbit-inner"></i><i class="profile-avatar-orbit-track orbit-outer"></i>';
    element.appendChild(orbit);
  }
}
function renderProfileAvatar(url) {
  const avatar = document.getElementById('profile-avatar-button');
  if (!avatar) return;
  if (url) {
    avatar.textContent = '';
    avatar.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
    avatar.classList.add('has-photo');
  } else {
    avatar.innerHTML = avatarPlaceholderSvg('person');
    avatar.style.backgroundImage = '';
    avatar.classList.remove('has-photo');
  }
  applyAvatarFrame(avatar, myProfile?.avatar_frame || 'orbit');
}

async function removeProfileAvatar() {
  if (!myProfile?.avatar_url) {
    renderProfileAvatar('');
    return;
  }
  const avatarUrl = myProfile.avatar_url;
  try {
    const { data: authData, error: authError } = await db.auth.getUser();
    if (authError || !authData?.user?.id) throw authError || new Error('Войди в аккаунт заново.');
    const { error: updateError } = await db.from('profiles')
      .update({ avatar_url: null })
      .eq('user_id', authData.user.id);
    if (updateError) throw updateError;

    myProfile.avatar_url = '';
    localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    renderProfileAvatar('');

    const marker = '/storage/v1/object/public/avatars/';
    const markerIndex = avatarUrl.indexOf(marker);
    if (markerIndex !== -1) {
      const objectPath = decodeURIComponent(avatarUrl.slice(markerIndex + marker.length).split('?')[0]);
      if (objectPath) {
        const { error: removeError } = await db.storage.from('avatars').remove([objectPath]);
        if (removeError) console.warn('Не удалось удалить файл старого аватара:', removeError);
      }
    }
    showOnetToast('Аватар удалён', 'В профиле снова отображается стандартный значок.');
  } catch (error) {
    console.error('Удаление аватара:', error);
    showOnetToast('Не удалось удалить аватар', error.message || 'Попробуй ещё раз.');
  }
}

async function uploadProfileAvatar(file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (file.size > 8 * 1024 * 1024) {
    showOnetToast('Слишком большое фото', 'Выбери изображение до 8 МБ.');
    return;
  }
  try {
    const { data: authData, error: authError } = await db.auth.getUser();
    if (authError || !authData?.user?.id) throw authError || new Error('Войди в аккаунт заново.');
    const userId = authData.user.id;
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = userId + '/' + Date.now() + '.' + ext;
    const { error: uploadError } = await db.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) throw uploadError;
    const { data } = db.storage.from('avatars').getPublicUrl(path);
    const avatarUrl = data?.publicUrl;
    if (!avatarUrl) throw new Error('Не удалось получить ссылку на фото.');
    const { error: updateError } = await db.from('profiles').update({ avatar_url: avatarUrl }).eq('user_id', userId);
    if (updateError) throw updateError;
    myProfile.avatar_url = avatarUrl;
    localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    renderProfileAvatar(avatarUrl);
    showOnetToast('Аватар обновлён', 'Теперь фотография сохранена в профиле.');
  } catch (error) {
    console.error('Загрузка аватара:', error);
    showOnetToast('Не удалось сменить аватар', error.message || 'Проверь настройки хранилища Supabase.');
  }
}

window.setChatWallpaper = function(type) {
  const allowed = ['none', 'stripes', 'circles', 'stars'];
  const wallpaper = allowed.includes(type) ? type : 'none';
  localStorage.setItem('onet_chat_wallpaper', wallpaper);
  document.body.dataset.chatWallpaper = wallpaper;
  allowed.forEach(name => {
    document.querySelectorAll('#check-wallpaper-' + name).forEach(el => el.classList.toggle('active', name === wallpaper));
  });
  void saveMyProfilePreferences();
};

window.openAppearanceSettings = function() {
  const screen = document.getElementById('screen-appearance');
  if (!screen) return;
  screen.classList.remove('enter-from-left', 'enter-from-right');
  screen.classList.add('active');
  document.getElementById('screen-profile')?.classList.remove('active');
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  document.getElementById('nav-profile')?.classList.add('active');
};

window.closeAppearanceSettings = function() {
  document.getElementById('screen-appearance')?.classList.remove('active');
  document.getElementById('screen-profile')?.classList.add('active');
};

(function initTheme() {
  const theme = localStorage.getItem('airnet_theme') || 'personal';
  applyTheme(theme, localStorage.getItem('airnet_custom_color') || '#B1DD8D');
  setChatWallpaper(localStorage.getItem('onet_chat_wallpaper') || 'none');
})();

// ================= ИГРОВЫЕ РЕКОРДЫ =================
const GAME_RECORD_LABELS = [
  ['golf', 'Гольф'], ['race', 'Гонки'],
  ['beat', 'Музыкальные пятки'], ['clicker', 'Кликер'], ['chase', 'Догонялки в Одинцово']
];
function renderGameRecords(container, records) {
  if (!container) return;
  const safe = records && typeof records === 'object' ? records : {};
  container.replaceChildren();
  GAME_RECORD_LABELS.forEach(([key, label]) => {
    const row = document.createElement('div');
    row.className = 'game-record-row';
    const name = document.createElement('span');
    name.textContent = label + ':';
    const value = document.createElement('strong');
    const score = Number(safe[key]);
    value.textContent = Number.isFinite(score) && score > 0 ? Math.floor(score).toLocaleString('ru-RU') + ' очков' : '—';
    row.append(name, value);
    container.appendChild(row);
  });
}
async function saveGameBest(game, score) {
  const value = Math.max(0, Math.floor(Number(score) || 0));
  if (!value || !myProfile) return;
  try {
    if (!myProfile.user_id) {
      const { data, error } = await db.auth.getUser();
      if (error || !data?.user?.id) throw error || new Error('Нет активного аккаунта.');
      myProfile.user_id = data.user.id;
    }
    const { data: current, error: readError } = await db.from('profiles')
      .select('game_records').eq('user_id', myProfile.user_id).maybeSingle();
    if (readError) throw readError;
    const records = current?.game_records && typeof current.game_records === 'object' ? current.game_records : {};
    if (value <= (Number(records[game]) || 0)) return;
    const next = { ...records, [game]: value };
    const { error: writeError } = await db.from('profiles')
      .update({ game_records: next }).eq('user_id', myProfile.user_id);
    if (writeError) throw writeError;
    renderGameRecords(document.getElementById('profile-game-records'), next);
  } catch (error) {
    console.warn('Сохранение игрового рекорда:', game, error);
  }
}

// ================= ПРОФИЛЬ =================
function renderPublicProfileSwitch(enabled) {
  const row = document.getElementById('public-profile-toggle');
  const checkbox = document.getElementById('check-public-profile');
  if (checkbox) checkbox.classList.toggle('active', Boolean(enabled));
  if (row) row.setAttribute('aria-checked', String(Boolean(enabled)));
}

function bindPublicProfileSwitch(initialValue) {
  const row = document.getElementById('public-profile-toggle');
  if (!row) return;
  renderPublicProfileSwitch(initialValue);
  if (row.dataset.bound === 'true') return;
  row.dataset.bound = 'true';

  const changePublicState = async () => {
    if (row.dataset.saving === 'true') return;
    const oldValue = row.getAttribute('aria-checked') === 'true';
    const nextValue = !oldValue;
    row.dataset.saving = 'true';
    row.style.opacity = '.65';
    try {
      if (!myProfile?.user_id) {
        const { data, error } = await db.auth.getUser();
        if (error || !data?.user?.id) throw error || new Error('Войди в ONet заново.');
        myProfile.user_id = data.user.id;
      }
      const { error } = await db.from('profiles')
        .update({ is_public: nextValue })
        .eq('user_id', myProfile.user_id);
      if (error) throw error;
      renderPublicProfileSwitch(nextValue);
      showOnetToast('Профиль обновлён', nextValue ? 'Теперь тебя можно найти в публичных профилях.' : 'Твой профиль скрыт из публичного списка.');
    } catch (error) {
      renderPublicProfileSwitch(oldValue);
      console.error('Переключение публичного профиля:', error);
      showOnetToast('Не удалось изменить профиль', error.message || 'Проверь подключение и повтори попытку.');
    } finally {
      row.dataset.saving = 'false';
      row.style.opacity = '';
    }
  };

  row.addEventListener('click', changePublicState);
  row.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      changePublicState();
    }
  });
}
function ensureProfileFrameControls() {
  const profile = document.querySelector('#screen-profile .profile-content');
  if (!profile) return;

  // Restore the frame picker immediately after the save-name button.
  const saveButton = profile.querySelector('#save-name-btn');
  const avatarRow = profile.querySelector('.avatar-action-row');
  if (saveButton && avatarRow) {
    let frameButton = profile.querySelector('.change-avatar-frame-button');
    if (!frameButton) {
      frameButton = document.createElement('button');
      frameButton.type = 'button';
      frameButton.className = 'change-avatar-frame-button';
      frameButton.textContent = '✧ Выбрать рамку профиля';
      frameButton.addEventListener('click', () => window.openAvatarFramePicker?.());
    }
    frameButton.textContent = 'Выбрать рамку профиля';
  if (frameButton.previousElementSibling !== saveButton) saveButton.insertAdjacentElement('afterend', frameButton);
    frameButton.hidden = false;
    frameButton.style.display = 'flex';
  }

  // Keep the messenger-time ring directly after the game records.
  const records = profile.querySelector('.profile-game-records-section');
  if (records) {
    let ring = profile.querySelector('#profile-messenger-time');
    if (!ring) {
      ring = document.createElement('div');
      ring.id = 'profile-messenger-time';
      ring.className = 'profile-messenger-time';
      ring.setAttribute('aria-label', 'Время, проведённое в ONet');
      ring.innerHTML = '<div class="messenger-time-ring"><div><strong>0</strong><span>минут</span></div></div><div class="messenger-time-caption">Проведено в ONet</div>';
    }
    if (records.nextElementSibling !== ring) records.insertAdjacentElement('afterend', ring);
    ring.hidden = false;
    ring.style.display = 'flex';
  }
}
async function initProfile() {
  ensureProfileFrameControls();
  if (!myProfile || !localStorage.getItem('onet_authenticated')) {
    throw new Error('Требуется вход в ONet');
  }

  const idEl = document.getElementById('profile-id');
  const nameEl = document.getElementById('profile-display-name');
  const nameInput = document.getElementById('profile-name-input');

  if (idEl) idEl.innerText = myProfile.id;
  if (nameEl) nameEl.innerText = myProfile.name;
  if (nameInput) nameInput.value = myProfile.name;
  renderProfileAvatar(myProfile.avatar_url || '');
  const avatarInput = document.getElementById('avatar-file-input');
  if (avatarInput && avatarInput.dataset.bound !== 'true') {
    avatarInput.dataset.bound = 'true';
    avatarInput.addEventListener('change', event => {
      const file = event.target.files?.[0];
      if (file) uploadProfileAvatar(file);
      event.target.value = '';
    });
  }

  const notificationsSection = document.querySelector('#screen-privacy .appearance-notifications');

  if (notificationsSection && !document.getElementById('notify-item')) {
    const notifyItem = document.createElement('div');
    notifyItem.id = 'notify-item';
    notifyItem.className = 'theme-item no-bottom-line';
    notifyItem.setAttribute('role', 'button');
    notifyItem.setAttribute('tabindex', '0');
    notifyItem.onclick = window.enableNotifications;

    notifyItem.innerHTML = `
      <span>Включить уведомления</span>
      <div class="theme-checkbox" id="check-notify" role="switch" aria-checked="false"></div>
    `;

    notifyItem.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        window.enableNotifications();
      }
    });

    notificationsSection.append(notifyItem);
    updateNotificationCheckbox();
  }

  try {
    const { data: authData } = await db.auth.getUser();
    if (authData?.user?.id) myProfile.user_id = authData.user.id;
    void saveMyProfilePreferences();

    const { data: profile } = await db
      .from('profiles')
      .select('username, is_public, avatar_url, game_records, avatar_frame, messenger_seconds')
      .eq('user_id', myProfile.user_id)
      .maybeSingle();

    if (profile) {
      bindPublicProfileSwitch(profile.is_public === true);
      myProfile.avatar_url = profile.avatar_url || '';
      myProfile.avatar_frame = normalizeAvatarFrame(profile.avatar_frame || localStorage.getItem('onet_avatar_frame_v1') || myProfile.avatar_frame);
      myProfile.messenger_seconds = Math.max(0, Number(profile.messenger_seconds) || 0);
      localStorage.setItem('onet_avatar_frame_v1', myProfile.avatar_frame);
      localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    } else {
      bindPublicProfileSwitch(false);
    }
    renderProfileAvatar(profile?.avatar_url || myProfile.avatar_url || '');
    renderMessengerTime(document.getElementById('profile-messenger-time'), Number(myProfile.messenger_seconds) || 0);
    const rankEl = document.getElementById('profile-rank-value');
    if (rankEl) rankEl.textContent = String(Math.floor((Number(myProfile.messenger_seconds) || 0) / 600));
    renderGameRecords(document.getElementById('profile-game-records'), profile?.game_records || {});

    if (profile?.username) {
      myProfile.name = profile.username;
      localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
      if (nameEl) nameEl.innerText = profile.username;
      if (nameInput) nameInput.value = profile.username;
    }
  } catch (e) {
    console.error('Загрузка профиля:', e);
  }

  setInterval(updateLastSeen, 30000);
  updateLastSeen();
  startMessengerTimeTracking();
}

function formatMessengerDuration(seconds) {
  const totalMinutes = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? (hours + ' ч. ' + minutes + ' мин.') : (totalMinutes + ' мин.');
}
function renderMessengerTime(container, seconds) {
  if (!container) return;
  const totalMinutes = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
  const minuteWord = totalMinutes % 10 === 1 && totalMinutes % 100 !== 11
    ? 'минута'
    : ([2, 3, 4].includes(totalMinutes % 10) && ![12, 13, 14].includes(totalMinutes % 100) ? 'минуты' : 'минут');
  const gradientId = 'messenger-time-gradient-' + (container.id || 'ring').replace(/[^a-z0-9_-]/gi, '');
  container.innerHTML =
    '<div class="messenger-time-ring" role="img" aria-label="' + totalMinutes + ' ' + minuteWord + '">' +
      '<svg class="messenger-time-svg" viewBox="0 0 148 148" aria-hidden="true" focusable="false">' +
        '<defs><linearGradient id="' + gradientId + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
          '<stop offset="0%" stop-color="var(--accent)" stop-opacity=".38"/>' +
          '<stop offset="48%" stop-color="var(--accent)" stop-opacity=".96"/>' +
          '<stop offset="100%" stop-color="var(--accent)" stop-opacity=".48"/>' +
        '</linearGradient></defs>' +
        '<circle cx="74" cy="74" r="61" fill="none" stroke="url(#' + gradientId + ')" stroke-width="9" stroke-linecap="round" stroke-dasharray="333 383" transform="rotate(-43 74 74)"/>' +
      '</svg>' +
      '<div><strong>' + totalMinutes + '</strong><span>' + minuteWord + '</span></div>' +
    '</div>' +
    '<div class="messenger-time-caption">Проведено в ONet</div>';
}
let onetMessengerTickAt = 0;
let onetMessengerPendingSeconds = 0;
let onetMessengerFlushBusy = false;
function onetMessengerIsActive() {
  if (document.visibilityState !== 'visible') return false;
  if (!document.querySelector('#screen-chats.active, #screen-chat-room.active, #screen-profile.active, #screen-appearance.active, #screen-privacy.active, #screen-testing.active')) return false;
  return true;
}
async function flushMessengerTime() {
  if (onetMessengerFlushBusy || onetMessengerPendingSeconds < 1 || !myProfile) return;
  onetMessengerFlushBusy = true;
  const amount = Math.min(120, Math.floor(onetMessengerPendingSeconds));
  try {
    const { data, error } = await db.rpc('onet_add_messenger_seconds', { p_seconds: amount });
    if (error) throw error;
    onetMessengerPendingSeconds -= amount;
    myProfile.messenger_seconds = Math.max(0, Number(data) || 0);
    localStorage.setItem('airnet_profile_v1', JSON.stringify(myProfile));
    const rank = Math.floor(myProfile.messenger_seconds / 600);
    const rankEl = document.getElementById('profile-rank-value');
    if (rankEl) rankEl.textContent = String(rank);
    renderMessengerTime(document.getElementById('profile-messenger-time'), myProfile.messenger_seconds);
    const ring = document.getElementById('partner-profile-messenger-time');
    if (ring && document.getElementById('partner-profile-id')?.textContent === String(myProfile.id)) renderMessengerTime(ring, myProfile.messenger_seconds);
  } catch (error) {
    console.warn('Учёт времени в ONet:', error);
  } finally {
    onetMessengerFlushBusy = false;
  }
}
function startMessengerTimeTracking() {
  if (window.onetMessengerTimerStarted) return;
  window.onetMessengerTimerStarted = true;
  onetMessengerTickAt = Date.now();
  const tick = () => {
    const now = Date.now();
    const elapsed = Math.max(0, Math.min(20, (now - onetMessengerTickAt) / 1000));
    onetMessengerTickAt = now;
    if (onetMessengerIsActive()) {
      onetMessengerPendingSeconds += elapsed;
      const visibleSeconds = Math.max(0, Number(myProfile?.messenger_seconds) || 0) + onetMessengerPendingSeconds;
      const rankEl = document.getElementById('profile-rank-value');
      if (rankEl) rankEl.textContent = String(Math.floor(visibleSeconds / 600));
      renderMessengerTime(document.getElementById('profile-messenger-time'), visibleSeconds);
      const partnerRing = document.getElementById('partner-profile-messenger-time');
      if (partnerRing && document.getElementById('partner-profile-id')?.textContent === String(myProfile?.id)) renderMessengerTime(partnerRing, visibleSeconds);
      if (onetMessengerPendingSeconds >= 30) void flushMessengerTime();
    }
  };
  setInterval(tick, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') void flushMessengerTime();
    onetMessengerTickAt = Date.now();
  });
  window.addEventListener('pagehide', () => { void flushMessengerTime(); });
}

async function updateLastSeen() {
  if (!myProfile) return;

  try {
    // last_seen is updated by the server-side presence workflow.
  } catch (e) {
    console.error('updateLastSeen:', e);
  }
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
        const { error } = await db
          .from('profiles')
          .update({ username: newName })
          .eq('user_id', authData.user.id);

        if (error) throw error;
      }
    } catch (e) {
      console.error('сохранение имени:', e);
    }

    alert('Имя сохранено!');

    if (currentChatId) loadMessages();
  });
}

// ================= НАВИГАЦИЯ =================
window.switchTab = function(tab) {
  const chats=document.getElementById('screen-chats'),profile=document.getElementById('screen-profile');
  const target=tab==='chats'?chats:profile;if(!target)return;
  // Нижняя навигация всегда возвращает в корневой экран и закрывает все вложенные разделы.
  ['screen-chat-room','screen-appearance','screen-privacy','screen-testing','screen-live-hub'].forEach(id=>document.getElementById(id)?.classList.remove('active','enter-from-left','enter-from-right'));
  document.querySelectorAll('.screen').forEach(screen=>{if(screen!==target)screen.classList.remove('active','enter-from-left','enter-from-right');});
  target.classList.remove('enter-from-left','enter-from-right');target.classList.add('active');
  if(tab==='profile') ensureProfileFrameControls();
  document.querySelectorAll('.nav-btn').forEach(btn=>{const active=btn.id===(tab==='chats'?'nav-chats':'nav-profile');btn.classList.toggle('active',active);btn.disabled=false;});
  if(tab==='chats')loadChatList();
  const nav=document.getElementById('bottom-nav');if(nav){nav.style.display='flex';nav.style.pointerEvents='auto';}
};

window.openGlobalChat = async function() {
  closeTypingChannel();
  currentChatId = 'global';
  currentPartnerId = null;
  currentPartnerName = '';
  clearInterval(statusInterval);

  const title = document.getElementById('chat-title-name');
  if (title) title.innerText = 'Общий чат';
  const profileButton = document.getElementById('chat-partner-profile-btn');
  if (profileButton) profileButton.hidden = true;
  const globalTitle = document.getElementById('chat-global-title');
  if (globalTitle) globalTitle.hidden = false;

  const status = document.getElementById('chat-status');
  if (status) {
    status.innerText = '';
    status.dataset.partnerId = '';
  }

  document.getElementById('screen-chats').classList.remove('active');
  document.getElementById('screen-chat-room').classList.add('active');

  void markChatAsRead('global');
  await loadMessages();
};

window.openPersonalChat = async function(chatId, partnerName, partnerId) {
  closeTypingChannel();
  const openingChatId = String(chatId);
  const openingPartnerId = String(partnerId || '');
  currentChatId = openingChatId;
  currentPartnerId = openingPartnerId;
  currentPartnerName = String(partnerName || partnerId || '');

  clearInterval(statusInterval);
  const title = document.getElementById('chat-title-name');
  if (title) title.innerText = currentPartnerName;
  void onetRefreshChatStreak(openingChatId);
  const profileButton = document.getElementById('chat-partner-profile-btn');
  if (profileButton) profileButton.hidden = false;
  const globalTitle = document.getElementById('chat-global-title');
  if (globalTitle) globalTitle.hidden = true;
  void updateChatHeaderAvatar(openingPartnerId);

  const status = document.getElementById('chat-status');
  if (status) {
    status.innerText = 'Загрузка…';
    status.dataset.partnerId = openingPartnerId;
  }

  document.getElementById('screen-chats').classList.remove('active');
  document.getElementById('screen-chat-room').classList.add('active');

  void markChatAsRead(openingChatId);
  await loadMessages();

  // Не запускаем запросы для чата, из которого пользователь уже ушёл.
  if (String(currentChatId) !== openingChatId) return;
  openTypingChannel(openingChatId);
  updateChatStatus(openingPartnerId);
  statusInterval = setInterval(() => {
    if (String(currentChatId) === openingChatId) updateChatStatus(openingPartnerId);
  }, 30000);
};

async function updateChatStatus(partnerId) {
  if (!partnerId) return;

  try {
    const { data } = await db
      .from('profiles')
      .select('last_seen')
      .eq('short_id', partnerId)
      .single();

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
      statusEl.classList.toggle('is-online', diffMin < 1);
    }
  } catch (e) {
    console.error('updateChatStatus:', e);
  }
}

// ================= СЕРИЯ ОБЩЕНИЯ =================
function onetLocalDayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function onetDayKeyOffset(offset) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return onetLocalDayKey(date);
}

function onetCalculateStreak(messages) {
  const activeDays = new Set((messages || []).map(message => onetLocalDayKey(message.created_at)).filter(Boolean));
  const today = onetDayKeyOffset(0);
  const yesterday = onetDayKeyOffset(-1);
  let cursor = activeDays.has(today) ? today : (activeDays.has(yesterday) ? yesterday : '');
  if (!cursor) return 0;
  let streak = 0;
  while (activeDays.has(cursor)) {
    streak++;
    const date = new Date(cursor + 'T12:00:00');
    date.setDate(date.getDate() - 1);
    cursor = onetLocalDayKey(date);
  }
  return streak >= 2 ? streak : 0;
}

function onetStreakMarkup(count) {
  if (!count || count < 2) return '';
  return '<span class="onet-chat-streak" title="Серия общения: ' + count + ' дней подряд" aria-label="Серия общения: ' + count + ' дней подряд"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="onet-flame-body" d="M13.2 2.8c.7 3.2-.5 4.7-2 6.1-.9-1.3-1.1-2.4-.9-3.5C7.2 7.7 5.2 10.2 5.2 13.4a6.8 6.8 0 0 0 13.6 0c0-3.6-2-7.5-5.6-10.6Z"/></svg><span class="onet-chat-streak-count">' + count + '</span></span>';
}

async function onetLoadStreaks(chatIds) {
  const ids = [...new Set((chatIds || []).map(String).filter(Boolean))];
  const result = new Map();
  if (!ids.length) return result;
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 400);
    const { data, error } = await db.from('messages').select('chat_id, created_at')
      .in('chat_id', ids).gte('created_at', cutoff.toISOString())
      .order('created_at', { ascending: false }).limit(2000);
    if (error) throw error;
    const grouped = new Map();
    (data || []).forEach(message => {
      const key = String(message.chat_id);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(message);
    });
    ids.forEach(id => result.set(id, onetCalculateStreak(grouped.get(id) || [])));
  } catch (error) {
    console.warn('Загрузка серий общения:', error.message || error);
  }
  return result;
}

async function onetRefreshChatStreak(chatId) {
  if (!chatId || chatId === 'global') return;
  const streaks = await onetLoadStreaks([chatId]);
  const count = streaks.get(String(chatId)) || 0;
  const listName = document.querySelector('[data-chat-id="' + CSS.escape(String(chatId)) + '"] .chat-name');
  if (listName) {
    listName.querySelector('.onet-chat-streak')?.remove();
    listName.insertAdjacentHTML('beforeend', onetStreakMarkup(count));
  }
  if (String(currentChatId) === String(chatId)) {
    const headerName = document.querySelector('.chat-header-person strong');
    if (headerName) {
      headerName.querySelector('.onet-chat-streak')?.remove();
      headerName.insertAdjacentHTML('beforeend', onetStreakMarkup(count));
    }
  }
}

// ================= СПИСОК ЧАТОВ =================
async function loadChatList() {
  const container = document.getElementById('chat-list-container');
  if (!container || !myProfile) return;

  if (!document.getElementById('global-chat-item')) {
    container.insertAdjacentHTML('afterbegin', `
      <div class="chat-item" id="global-chat-item" onclick="openGlobalChat()">
        <div class="chat-avatar chat-avatar-global">${avatarPlaceholderSvg('chat')}</div>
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
    const chatStreaks = await onetLoadStreaks(chats.map(chat => chat.id));

    container.querySelectorAll('[data-chat-id]').forEach(el => {
      if (!activeIds.has(String(el.dataset.chatId))) el.remove();
    });

    for (const chat of chats) {
      const partnerId = chat.user1_id === myProfile.id ? chat.user2_id : chat.user1_id;

      const { data: partnerProfile } = await db.from('profiles')
        .select('username, avatar_url, avatar_frame')
        .eq('short_id', partnerId)
        .maybeSingle();

      const partnerName = partnerProfile?.username || partnerId;
      let chatEl = container.querySelector(`[data-chat-id="${chat.id}"]`);

      if (!chatEl) {
        chatEl = document.createElement('div');
        chatEl.className = 'chat-item swipeable';
        chatEl.dataset.chatId = chat.id;

        chatEl.innerHTML = `
          <div class="swipe-delete-bg">Удалить</div>
          <div class="chat-content">
            <div class="chat-avatar">${avatarPlaceholderSvg('person')}</div>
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
      if (nameEl) {
        nameEl.textContent = partnerName;
        const streak = chatStreaks.get(String(chat.id)) || 0;
        if (streak) nameEl.insertAdjacentHTML('beforeend', onetStreakMarkup(streak));
      }
      const avatarEl = chatEl.querySelector('.chat-avatar');
      if (avatarEl) {
        if (partnerProfile?.avatar_url) {
          // Remove only the placeholder; preserve the frame wrapper and its running orbit tracks.
          avatarEl.querySelector(':scope > .avatar-placeholder-icon')?.remove();
        } else if (!avatarEl.querySelector(':scope > .avatar-placeholder-icon')) {
          avatarEl.querySelector(':scope > .avatar-frame-orbits')?.remove();
          avatarEl.insertAdjacentHTML('afterbegin', avatarPlaceholderSvg('person'));
        }
        avatarEl.style.backgroundImage = partnerProfile?.avatar_url ? 'url("' + partnerProfile.avatar_url.replace(/"/g, '%22') + '")' : '';
        avatarEl.classList.toggle('has-photo', !!partnerProfile?.avatar_url);
        applyAvatarFrame(avatarEl, partnerProfile?.avatar_frame || 'orbit');
      }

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
  } catch (e) {
    console.error('checkUnread:', e);
  }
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
  } catch (e) {
    console.error('markChatAsRead:', e);
  }
}

// ================= СВАЙП ДЛЯ УДАЛЕНИЯ =================
function setupSwipeToDelete(el, chatId, container) {
  let startX = 0;
  let currentX = 0;
  let isDragging = false;
  let hasMoved = false;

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
    if (deltaX < 0) {
      content.style.transform = `translateX(${Math.max(deltaX, -window.innerWidth)}px)`;
    }
  }, { passive: true });

  el.addEventListener('touchend', () => {
    if (!isDragging) return;

    isDragging = false;
    content.style.transition = 'transform 0.2s ease';

    const deltaX = currentX - startX;

    if (!hasMoved) {
      content.style.transform = 'translateX(0)';
      return;
    }

    if (deltaX < -window.innerWidth * 0.5) {
      content.style.transform = 'translateX(-100%)';

      setTimeout(async () => {
        el.classList.add('removing');

        setTimeout(async () => {
          try {
            const { error } = await db.from('chats').delete().eq('id', chatId);

            if (error) throw error;

            el.remove();
          } catch (e) {
            console.error('delete chat:', e);
            content.style.transform = 'translateX(0)';
            alert('Не удалось удалить чат: ' + e.message);
          }
        }, 300);
      }, 200);
    } else {
      content.style.transform = 'translateX(0)';
    }

    startX = 0;
    currentX = 0;
    hasMoved = false;
  });
}

// ================= МОДАЛЬНОЕ ОКНО =================
const modal = document.getElementById('new-chat-modal');
const newChatBtn = document.getElementById('new-chat-btn');
const publicProfilesModal = document.getElementById('public-profiles-modal');
const publicProfilesList = document.getElementById('public-profiles-list');
const openPublicProfilesBtn = document.getElementById('open-public-profiles-btn');
const publicProfilesBackBtn = document.getElementById('public-profiles-back');

if (newChatBtn) {
  newChatBtn.addEventListener('click', () => {
    if (modal) modal.classList.add('show');
  });
}

window.closeModal = function() {
  if (modal) modal.classList.remove('show');
  const input = document.getElementById('search-id-input');
  if (input) input.value = '';
};

async function openOrCreatePersonalChat(profile) {
  const targetId = String(profile?.short_id || '').trim();
  const partnerName = String(profile?.username || targetId || 'Пользователь');
  if (!targetId || !/^\d+$/.test(targetId)) throw new Error('У профиля некорректный ID.');
  if (targetId === String(myProfile.id)) throw new Error('Это ваш собственный профиль.');

  const { data: existing, error: existingError } = await db.from('chats').select('*')
    .or('and(user1_id.eq.' + myProfile.id + ',user2_id.eq.' + targetId + '),and(user1_id.eq.' + targetId + ',user2_id.eq.' + myProfile.id + ')')
    .maybeSingle();
  if (existingError) throw existingError;

  let chat = existing;
  if (!chat) {
    const { data: newChat, error: chatError } = await db.from('chats')
      .insert([{ user1_id: String(myProfile.id), user2_id: targetId }])
      .select().single();
    if (chatError) throw chatError;
    chat = newChat;

    const { error: systemMessageError } = await db.from('messages').insert([{
      username: 'Система',
      content: 'Пользователь ' + myProfile.name + ' создал чат с ' + partnerName,
      chat_id: chat.id,
      sender_id: 'system'
    }]);
    if (systemMessageError) console.warn('Системное сообщение не добавлено:', systemMessageError.message);
  }

  if (modal) modal.classList.remove('show');
  if (publicProfilesModal) publicProfilesModal.classList.remove('show');
  const input = document.getElementById('search-id-input');
  if (input) input.value = '';
  await loadChatList();
  await openPersonalChat(chat.id, partnerName, targetId);
}

window.closePublicProfiles = function(returnToNewChat = true) {
  if (publicProfilesModal) publicProfilesModal.classList.remove('show');
  if (returnToNewChat && modal) modal.classList.add('show');
};

async function loadPublicProfiles() {
  if (!publicProfilesList || !myProfile) return;
  publicProfilesList.innerHTML = '<div class="public-profiles-state">Загружаем профили…</div>';
  try {
    const { data, error } = await db.from('profiles')
      .select('short_id, username, is_public, avatar_url')
      .eq('is_public', true)
      .neq('short_id', String(myProfile.id))
      .order('username', { ascending: true });
    if (error) throw error;

    publicProfilesList.innerHTML = '';
    const profiles = data || [];
    if (!profiles.length) {
      publicProfilesList.innerHTML = '<div class="public-profiles-state">Пока нет доступных публичных профилей.</div>';
      return;
    }

    profiles.forEach(profile => {
      const card = document.createElement('div');
      card.className = 'public-profile-card';
      const avatar = document.createElement('div');
      avatar.className = 'public-profile-avatar';
      if (profile.avatar_url) {
        const image = document.createElement('img');
        image.src = profile.avatar_url;
        image.alt = '';
        image.loading = 'lazy';
        avatar.appendChild(image);
      } else {
        avatar.textContent = '👤';
      }
      const details = document.createElement('div');
      details.className = 'public-profile-details';
      const name = document.createElement('strong');
      name.textContent = profile.username || 'Пользователь';
      const id = document.createElement('span');
      id.textContent = 'ID: ' + profile.short_id;
      const write = document.createElement('button');
      write.type = 'button';
      write.className = 'public-profile-write-btn';
      write.textContent = 'Написать';
      write.addEventListener('click', async () => {
        write.disabled = true;
        write.textContent = 'Открываем…';
        try {
          await openOrCreatePersonalChat(profile);
        } catch (error) {
          console.error('Открытие публичного профиля:', error);
          showOnetToast('Не удалось создать чат', error.message || 'Попробуй ещё раз.');
          write.disabled = false;
          write.textContent = 'Написать';
        }
      });
      details.append(name, id);
      card.append(avatar, details, write);
      publicProfilesList.appendChild(card);
    });
  } catch (error) {
    console.error('Загрузка публичных профилей:', error);
    publicProfilesList.innerHTML = '';
    const state = document.createElement('div');
    state.className = 'public-profiles-state';
    state.textContent = 'Не удалось загрузить список. ' + (error.message || 'Попробуй ещё раз.');
    publicProfilesList.appendChild(state);
  }
}

if (openPublicProfilesBtn) {
  openPublicProfilesBtn.addEventListener('click', async () => {
    if (modal) modal.classList.remove('show');
    if (publicProfilesModal) publicProfilesModal.classList.add('show');
    await loadPublicProfiles();
  });
}
if (publicProfilesBackBtn) {
  publicProfilesBackBtn.addEventListener('click', () => window.closePublicProfiles(true));
}

window.createNewChat = async function() {
  const input = document.getElementById('search-id-input');
  if (!input || !myProfile) return;
  const targetId = input.value.trim();
  if (!/^\d{4}$/.test(targetId)) {
    alert('Введите ID из четырёх цифр.');
    return;
  }
  if (targetId === String(myProfile.id)) {
    alert('Это ваш собственный ID.');
    return;
  }
  try {
    const { data: profile, error: profileError } = await db.from('profiles')
      .select('short_id, username')
      .eq('short_id', targetId)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) {
      alert('Профиль с таким ID не найден. Проверьте ID и доступ к таблице profiles.');
      return;
    }
    await openOrCreatePersonalChat(profile);
  } catch (error) {
    console.error('createNewChat:', error);
    alert('Ошибка создания чата: ' + (error.message || error));
  }
};

// ================= СООБЩЕНИЯ =================
const messagesDiv = document.getElementById('messages');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const attachBtn = document.getElementById('attach-btn');
const attachmentMenu = document.getElementById('attachment-menu');
const attachPhotoBtn = document.getElementById('attach-photo-btn');
const photoInput = document.getElementById('photo-input');
const photoExchangeInput = document.getElementById('photo-exchange-input');
const chatTitleCount = document.getElementById('chat-title-count');
const ONET_IMAGE_PREFIX = 'ONET_IMAGE:';
const ONET_PHOTO_EXCHANGE_PREFIX = 'ONET_PHOTO_EXCHANGE:';
const ONET_GOLF_PREFIX = 'ONET_GOLF:';
const ONET_BEAT_PREFIX = 'ONET_BEAT:';
const beatChallengeStates = new Map();
let activeBeatGame = null;
const ONET_RACE_PREFIX = 'ONET_RACE:';
const ONET_YELLOW_PREFIX = 'ONET_YELLOW_CLICKER:';
const ONET_CHASE_PREFIX = 'ONET_ODINTSOVO_CHASE:';
const yellowChallengeStates = new Map();
const raceChallengeStates = new Map();
let activeRaceGame = null;
const odintsovoChallengeStates = new Map();
const golfChallengeStates = new Map();
let activeGolfGame = null;
const ONET_AUDIO_PREFIX = 'ONET_AUDIO:';
const ONET_VIDEO_NOTE_PREFIX = 'ONET_VIDEO_NOTE:';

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
  if (chatTitleCount) {
    chatTitleCount.innerText = `${messageCount} ${getPlural(messageCount, ['сообщение', 'сообщения', 'сообщений'])}`;
  }
}

async function loadMessages() {
  closeMessageOverlays();
  if (!messagesDiv) return;

  const requestedChatId = String(currentChatId);
  const requestId = ++chatLoadSequence;

  messagesDiv.classList.add('is-loading');
  messagesDiv.innerHTML = '<div class="chat-loading"><span class="chat-loading-spinner"></span><span>Загружаем сообщения…</span></div>';
  lastMessageId = 0;
  photoExchangeStates.clear();
  golfChallengeStates.clear();
  raceChallengeStates.clear();
  yellowChallengeStates.clear();
  beatChallengeStates.clear();

  try {
    let query = db.from('messages').select('*').order('created_at', { ascending: true });

    if (requestedChatId === 'global') query = query.is('chat_id', null);
    else query = query.eq('chat_id', requestedChatId);

    const { data: messages, error: messagesError } = await query;
    if (messagesError) throw messagesError;
    if (requestId !== chatLoadSequence || requestedChatId !== String(currentChatId)) return;

    const { data: profiles } = await db.from('profiles').select('short_id, username, avatar_url');
    if (requestId !== chatLoadSequence || requestedChatId !== String(currentChatId)) return;

    const profileMap = {};
    if (profiles) profiles.forEach(profile => {
      profileMap[String(profile.short_id)] = profile;
    });

    messagesDiv.innerHTML = '';
    const allMessages = messages || [];
    messageCount = allMessages.filter(message => {
      if (message.username === 'Система') return false;
      const event = parsePhotoExchangeEvent(message.content);
      const golfEvent = parseGolfEvent(message.content);
      const raceEvent = parseRaceEvent(message.content);
      return (!event || event.type === 'offer') && (!golfEvent || golfEvent.type === 'offer') && (!raceEvent || raceEvent.type === 'offer');
    }).length;
    updateTitle();

    allMessages.forEach(message => {
      if (message.sender_id && profileMap[String(message.sender_id)]) {
        const senderProfile = profileMap[String(message.sender_id)];
        message.username = senderProfile.username;
        message.avatar_url = senderProfile.avatar_url || '';
      }
      addMessageToScreen(message);
      if (Number(message.id) > Number(lastMessageId)) lastMessageId = Number(message.id);
    });

    if (!allMessages.length) {
      messagesDiv.innerHTML = '<div class="chat-empty-state">Пока здесь нет сообщений</div>';
    }
    await Promise.all([loadPinnedMessage(), loadMessageReactions()]);
  } catch (error) {
    console.error('loadMessages:', error);
    if (requestId === chatLoadSequence && requestedChatId === String(currentChatId)) {
      messagesDiv.innerHTML = '<div class="chat-empty-state">Не удалось загрузить сообщения. Проверьте соединение и попробуйте ещё раз.</div>';
    }
  } finally {
    if (requestId === chatLoadSequence) {
      messagesDiv.classList.remove('is-loading');
    }
  }
}

function isPhotoMessage(content) {
  return typeof content === 'string' && content.startsWith(ONET_IMAGE_PREFIX);
}

function getPhotoPath(content) {
  if (!isPhotoMessage(content)) return null;

  const path = content.slice(ONET_IMAGE_PREFIX.length);
  const parts = path.split('/');

  if (
    parts.length !== 3 ||
    !/^[a-z0-9-]+$/i.test(parts[0]) ||
    !/^[a-f0-9-]{36}$/i.test(parts[1]) ||
    !/^[a-z0-9._-]+$/i.test(parts[2])
  ) {
    return null;
  }

  return path;
}


function getAudioPath(content) {
  if (typeof content !== 'string' || !content.startsWith(ONET_AUDIO_PREFIX)) return null;
  const path = content.slice(ONET_AUDIO_PREFIX.length);
  const parts = path.split('/');
  if (parts.length !== 3 || !/^[a-z0-9_-]+$/i.test(parts[0]) ||
      !/^[a-f0-9-]{36}$/i.test(parts[1]) || !/^[a-z0-9._-]+$/i.test(parts[2])) return null;
  return path;
}

function getVideoNotePath(content) {
  if (typeof content !== 'string' || !content.startsWith(ONET_VIDEO_NOTE_PREFIX)) return null;
  const path = content.slice(ONET_VIDEO_NOTE_PREFIX.length);
  const parts = path.split('/');
  if (parts.length !== 3 || !/^[a-z0-9_-]+$/i.test(parts[0]) ||
      !/^[a-f0-9-]{36}$/i.test(parts[1]) || !/^[a-z0-9._-]+$/i.test(parts[2])) return null;
  return path;
}

async function loadVoiceAudio(audioElement, filePath) {
  try {
    const { data, error } = await db.storage.from('chat-voice').createSignedUrl(filePath, 86400);
    if (error || !data?.signedUrl) throw error || new Error('Не удалось открыть голосовое.');
    audioElement.src = data.signedUrl;
    audioElement.load();
  } catch (error) {
    console.warn('Загрузка голосового:', error);
    audioElement.controls = false;
    audioElement.insertAdjacentText('afterend', 'Не удалось загрузить голосовое');
  }
}



function parseGolfEvent(content) {
  if (typeof content !== 'string' || !content.startsWith(ONET_GOLF_PREFIX)) return null;
  try {
    const payload = JSON.parse(content.slice(ONET_GOLF_PREFIX.length));
    return payload && typeof payload === 'object' ? payload : null;
  } catch (error) {
    console.warn('Некорректное событие гольфа:', error);
    return null;
  }
}

async function sendGolfEvent(payload) {
  const { data, error } = await db.from('messages').insert([{
    username: myProfile.name,
    content: ONET_GOLF_PREFIX + JSON.stringify(payload),
    chat_id: String(currentChatId),
    sender_id: String(myProfile.id)
  }]).select().single();
  if (error) throw error;
  if (data && String(currentChatId) === String(data.chat_id)) addMessageToScreen(data);
  if (data?.id && Number(data.id) > Number(lastMessageId)) lastMessageId = Number(data.id);
}

async function startGolfChallenge() {
  if (!myProfile) return;
  if (!currentChatId || currentChatId === 'global' || !currentPartnerId) {
    showOnetToast('Гольф', 'Предложить игру можно только в личном чате.');
    return;
  }
  const gameId = window.crypto?.randomUUID ? window.crypto.randomUUID() : 'golf-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  try {
    await sendGolfEvent({
      type: 'offer',
      gameId,
      creatorId: String(myProfile.id),
      creatorName: String(myProfile.name || 'Пользователь'),
      partnerId: String(currentPartnerId),
      partnerName: String(currentPartnerName || currentPartnerId),
      layoutSeed: Math.floor(Math.random() * 2147483000) + 1
    });
    attachmentMenu?.classList.remove('show');
  } catch (error) {
    console.error('Предложение игры в гольф:', error);
    showOnetToast('Не удалось предложить игру', error.message || 'Попробуй ещё раз.');
  }
}

function golfPlayerLabel(state, id) {
  return String(id) === String(state.creatorId) ? state.creatorName : state.partnerName;
}

function renderGolfChallenge(state) {
  if (!state?.card || !myProfile) return;
  const me = String(myProfile.id);
  const other = String(state.creatorId) === me ? String(state.partnerId) : String(state.creatorId);
  const own = state.results[me];
  const rival = state.results[other];
  const ownBox = state.card.querySelector('[data-golf-player="own"]');
  const rivalBox = state.card.querySelector('[data-golf-player="rival"]');
  const fill = (box, label, result, isMe) => {
    if (!box) return;
    box.replaceChildren();
    const name = document.createElement('strong');
    name.textContent = label;
    const score = document.createElement('span');
    score.className = 'golf-player-score';
    score.textContent = result ? result.points + ' очков' : 'Ожидает игру';
    const detail = document.createElement('small');
    detail.textContent = result ? result.levels.map((v, i) => 'Ур. ' + (i + 1) + ': ' + v.points).join(' · ') : '3 поля разной сложности';
    box.append(name, score, detail);
    if (isMe && !result) {
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'golf-play-button';
      play.textContent = 'Играть';
      play.addEventListener('click', () => openGolfGame(state.gameId));
      box.appendChild(play);
    } else if (isMe && result) {
      const done = document.createElement('span');
      done.className = 'golf-done-label';
      done.textContent = 'Вы сыграли';
      box.appendChild(done);
    }
  };
  fill(ownBox, 'Вы', own, true);
  fill(rivalBox, golfPlayerLabel(state, other), rival, false);
  const note = state.card.querySelector('.golf-card-note');
  const winner = state.card.querySelector('.golf-winner');
  if (own && rival) {
    const winnerText = own.points === rival.points ? 'Ничья!' : (own.points > rival.points ? 'Вы победили!' : golfPlayerLabel(state, other) + ' победил(а)!');
    winner.textContent = winnerText + ' Итог: ' + own.points + ' : ' + rival.points;
    winner.hidden = false;
    note.textContent = 'Оба игрока прошли все три поля.';
  } else {
    winner.hidden = true;
    note.textContent = own ? 'Ваш результат сохранён. Ждём, пока сыграет собеседник.' : (rival ? golfPlayerLabel(state, other) + ' уже сыграл(а). Теперь ваша очередь!' : 'Каждый проходит три поля самостоятельно. Победит тот, кто наберёт больше очков.');
  }
}

function handleGolfMessage(message, event) {
  if (!event?.gameId) return;
  const gameId = String(event.gameId);
  let state = golfChallengeStates.get(gameId);
  if (event.type === 'offer') {
    if (!state) {
      state = {
        gameId,
        creatorId: String(event.creatorId || message.sender_id),
        creatorName: String(event.creatorName || message.username || 'Пользователь'),
        partnerId: String(event.partnerId || ''),
        partnerName: String(event.partnerName || 'Собеседник'),
        layoutSeed: Number(event.layoutSeed) || golfHashSeed(gameId),
        results: {},
        card: null
      };
      golfChallengeStates.set(gameId, state);
    }
    if (!state.card) {
      const intro = document.createElement('div');
      intro.className = 'message system golf-intro';
      intro.textContent = state.creatorId === String(myProfile?.id)
        ? 'Вы предложили сыграть в гольф'
        : state.creatorName + ' предложил(а) вам сыграть в гольф';
      messagesDiv.appendChild(intro);
      const card = document.createElement('section');
      card.className = 'golf-challenge-card';
      card.dataset.golfId = gameId;
      card.innerHTML =
        '<div class="golf-card-heading"><span class="golf-card-mark">⛳</span><div><strong>Одиночная игра</strong><small>Гольф · 3 поля · 3 уровня сложности</small></div></div>' +
        '<p class="golf-card-note">Каждый проходит три поля самостоятельно. Победит тот, кто наберёт больше очков.</p>' +
        '<div class="golf-score-columns"><div class="golf-player-box" data-golf-player="own"></div><div class="golf-player-box" data-golf-player="rival"></div></div>' +
        '<div class="golf-winner" hidden></div>';
      messagesDiv.appendChild(card);
      state.card = card;
    }
    renderGolfChallenge(state);
  } else if (event.type === 'result') {
    if (!state) return;
    const playerId = String(event.playerId || message.sender_id || '');
    if (playerId && event.result && !state.results[playerId]) {
      state.results[playerId] = event.result;
      renderGolfChallenge(state);
    }
  }
}

function golfHashSeed(value) {
  let hash = 2166136261;
  for (const char of String(value || 'onet')) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0 || 1;
}

function golfSeededRandom(seed) {
  let value = seed >>> 0;
  return function() {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function golfCourses(seed) {
  const layouts = [
    { name: 'Лужайка', difficulty: 'Лёгкий', start: [180, 475], hole: [180, 82], count: 2 },
    { name: 'Поворот', difficulty: 'Средний', start: [55, 475], hole: [305, 82], count: 5 },
    { name: 'Узкий проход', difficulty: 'Сложный', start: [180, 490], hole: [180, 70], count: 8 }
  ];
  return layouts.map((layout, level) => {
    const random = golfSeededRandom((Number(seed) || 1) + (level + 1) * 0x9E3779B9);
    const obstacles = [];
    let attempts = 0;
    while (obstacles.length < layout.count && attempts < 180) {
      attempts++;
      // Keep every obstacle in the central playing area; difficulty grows by density.
      const x = 91 + random() * 178;
      const y = 158 + random() * 252;
      const r = 19 + random() * (level === 0 ? 5 : level === 1 ? 7 : 9);
      const fromStart = Math.hypot(x - layout.start[0], y - layout.start[1]);
      const fromHole = Math.hypot(x - layout.hole[0], y - layout.hole[1]);
      const clearOfOthers = obstacles.every(o => Math.hypot(x - o.x, y - o.y) > r + o.r + 24);
      if (fromStart > r + 62 && fromHole > r + 58 && clearOfOthers) {
        obstacles.push({ x: Math.round(x), y: Math.round(y), r: Math.round(r) });
      }
    }
    return {
      name: layout.name,
      difficulty: layout.difficulty,
      start: layout.start.slice(),
      hole: layout.hole.slice(),
      walls: [[18,18,324,524]],
      obstacles
    };
  });
}

function openGolfGame(gameId) {
  const state = golfChallengeStates.get(String(gameId));
  if (!state || !myProfile) return;
  if (state.results[String(myProfile.id)]) {
    showOnetToast('Одиночная игра', 'Ты уже прошёл эту игру.');
    return;
  }
  closeGolfGame();
  const overlay = document.createElement('div');
  overlay.id = 'onet-golf-overlay';
  overlay.className = 'onet-golf-overlay';
  overlay.innerHTML =
    '<div class="onet-golf-shell">' +
      '<header class="onet-golf-top"><button type="button" class="onet-golf-close" aria-label="Закрыть">×</button><div><strong>⛳ Одиночная игра</strong><small id="golf-level-caption">Поле 1 из 3</small></div><span class="golf-total-score" id="golf-total-score">0 очков</span></header>' +
      '<div class="golf-level-progress"><i></i><i></i><i></i></div>' +
      '<div class="golf-course-meta"><strong id="golf-course-name">Лужайка</strong><span id="golf-course-difficulty">Лёгкий</span></div>' +
      '<div class="golf-canvas-wrap"><canvas id="golf-course-canvas" width="360" height="560"></canvas><div class="golf-aim-hint" id="golf-aim-hint">Потяни мяч назад — стрелка покажет направление и силу</div></div>' +
      '<div class="golf-power-legend"><span><i class="weak"></i>Слабый</span><span><i class="medium"></i>Средний</span><span><i class="strong"></i>Сильный</span></div>' +
      '<div class="golf-stats"><div><small>Удары</small><strong id="golf-strokes">0</strong></div><div><small>Время</small><strong id="golf-time">0:00</strong></div><div><small>Очки поля</small><strong id="golf-hole-points">—</strong></div></div>' +
      '<button type="button" class="golf-next-button" id="golf-next-button" hidden>Следующее поле</button>' +
    '</div>';
  document.body.appendChild(overlay);
  activeGolfGame = { gameId: String(gameId), layoutSeed: Number(state.layoutSeed) || golfHashSeed(gameId), overlay, level: 0, total: 0, levels: [], strokes: 0, startedAt: Date.now(), ball: null, velocity: {x:0,y:0}, dragging: false, pointer: null, raf: 0, completed: false, levelStartedAt: Date.now() };
  overlay.querySelector('.onet-golf-close').addEventListener('click', closeGolfGame);
  overlay.querySelector('#golf-next-button').addEventListener('click', advanceGolfLevel);
  const canvas = overlay.querySelector('canvas');
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', golfPointerDown, {passive:false});
  canvas.addEventListener('pointermove', golfPointerMove, {passive:false});
  canvas.addEventListener('pointerup', golfPointerUp, {passive:false});
  canvas.addEventListener('pointercancel', golfPointerCancel);
  canvas.addEventListener('lostpointercapture', golfPointerCancel);
  startGolfLevel();
}

function closeGolfGame() {
  if (!activeGolfGame) return;
  cancelAnimationFrame(activeGolfGame.raf);
  activeGolfGame.overlay.remove();
  activeGolfGame = null;
}

function startGolfLevel() {
  const g = activeGolfGame;
  if (!g) return;
  const course = golfCourses(g.layoutSeed || golfHashSeed(g.gameId))[g.level];
  g.course = course;
  g.ball = {x:course.start[0], y:course.start[1], r:8};
  g.velocity = {x:0,y:0};
  g.strokes = 0;
  g.dragging = false;
  g.completed = false;
  g.levelStartedAt = Date.now();
  g.overlay.querySelector('#golf-level-caption').textContent = 'Поле ' + (g.level + 1) + ' из 3';
  g.overlay.querySelector('#golf-course-name').textContent = course.name;
  g.overlay.querySelector('#golf-course-difficulty').textContent = course.difficulty;
  g.overlay.querySelector('#golf-strokes').textContent = '0';
  g.overlay.querySelector('#golf-hole-points').textContent = '—';
  g.overlay.querySelector('#golf-next-button').hidden = true;
  g.overlay.querySelector('#golf-aim-hint').textContent = 'Потяни мяч назад — стрелка покажет направление и силу';
  g.overlay.querySelectorAll('.golf-level-progress i').forEach((el,i)=>el.classList.toggle('done',i<g.level));
  drawGolfCourse();
  golfAnimate();
}

function golfCanvasPoint(event) {
  const canvas = activeGolfGame?.overlay.querySelector('canvas');
  if (!canvas) return {x:0,y:0};
  const rect = canvas.getBoundingClientRect();
  return {x:(event.clientX-rect.left)*360/rect.width,y:(event.clientY-rect.top)*560/rect.height};
}
function golfPointerDown(event) {
  const g = activeGolfGame;
  if (event.cancelable) event.preventDefault();
  if (!g || g.completed || !event.isPrimary || Math.hypot(g.velocity.x,g.velocity.y)>.15) return;
  const p = golfCanvasPoint(event);
  if (Math.hypot(p.x-g.ball.x,p.y-g.ball.y)>38) return;
  g.dragging = true;
  g.pointerId = event.pointerId;
  g.pointer = p;
  try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) {}
  drawGolfCourse();
}
function golfPointerMove(event) {
  const g = activeGolfGame;
  if (!g?.dragging || event.pointerId !== g.pointerId) return;
  if (event.cancelable) event.preventDefault();
  g.pointer = golfCanvasPoint(event);
  drawGolfCourse();
}

// Общий звук интерфейса и сообщений. Запускается только после жеста пользователя.
let onetArcadeAudioContext = null;
function onetGetArcadeAudioContext() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    if (!onetArcadeAudioContext) onetArcadeAudioContext = new AudioCtor();
    if (onetArcadeAudioContext.state === 'suspended') onetArcadeAudioContext.resume().catch(()=>{});
    return onetArcadeAudioContext;
  } catch (_) { return null; }
}
function onetUnlockAppAudio() {
  const ctx = onetGetArcadeAudioContext();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(()=>{});
  const raceCtx = activeRaceGame?.engineAudio?.ctx;
  if (raceCtx && raceCtx.state === 'suspended') raceCtx.resume().catch(()=>{});
}
document.addEventListener('pointerdown', onetUnlockAppAudio, true);
document.addEventListener('keydown', onetUnlockAppAudio, true);

function onetPlayMessageSound(kind) {
  const ctx = onetGetArcadeAudioContext();
  if (!ctx) return;
  const play = () => {
    try {
      const t = ctx.currentTime;
      const notes = kind === 'received' ? [560, 790] : [690];
      notes.forEach((frequency, index) => {
        const start = t + index * (kind === 'received' ? .105 : 0);
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(frequency, start);
        osc.frequency.exponentialRampToValueAtTime(frequency * (kind === 'received' ? 1.12 : .78), start + .095);
        gain.gain.setValueAtTime(.0001, start);
        gain.gain.exponentialRampToValueAtTime(kind === 'received' ? .105 : .085, start + .012);
        gain.gain.exponentialRampToValueAtTime(.0001, start + .14);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(start); osc.stop(start + .15);
      });
    } catch (_) {}
  };
  if (ctx.state === 'suspended') ctx.resume().then(play).catch(()=>{});
  else play();
}
function onetPlayGolfHit(power) {
  const ctx = onetGetArcadeAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const strength = Math.max(.22, Math.min(1, Number(power) || .5));
  try {
    // Short broadband club strike, with a compact low body and bright contact click.
    const duration = .105;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2);
    const crack = ctx.createBufferSource(), crackFilter = ctx.createBiquadFilter(), crackGain = ctx.createGain();
    crack.buffer = buffer; crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(1750 + strength * 850, now); crackFilter.Q.value = .72;
    crackGain.gain.setValueAtTime(.0001, now);
    crackGain.gain.exponentialRampToValueAtTime(.34 * strength, now + .002);
    crackGain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    crack.connect(crackFilter); crackFilter.connect(crackGain); crackGain.connect(ctx.destination);
    crack.start(now); crack.stop(now + duration);

    const body = ctx.createOscillator(), bodyFilter = ctx.createBiquadFilter(), bodyGain = ctx.createGain();
    body.type = 'sine'; body.frequency.setValueAtTime(145 + strength * 48, now);
    body.frequency.exponentialRampToValueAtTime(72 + strength * 12, now + .075);
    bodyFilter.type = 'lowpass'; bodyFilter.frequency.value = 520;
    bodyGain.gain.setValueAtTime(.0001, now);
    bodyGain.gain.exponentialRampToValueAtTime(.19 * strength, now + .003);
    bodyGain.gain.exponentialRampToValueAtTime(.0001, now + .105);
    body.connect(bodyFilter); bodyFilter.connect(bodyGain); bodyGain.connect(ctx.destination);
    body.start(now); body.stop(now + .11);

    const click = ctx.createOscillator(), clickGain = ctx.createGain();
    click.type = 'triangle'; click.frequency.setValueAtTime(2450 + strength * 500, now);
    click.frequency.exponentialRampToValueAtTime(900, now + .022);
    clickGain.gain.setValueAtTime(.075 * strength, now);
    clickGain.gain.exponentialRampToValueAtTime(.0001, now + .028);
    click.connect(clickGain); clickGain.connect(ctx.destination);
    click.start(now); click.stop(now + .03);
  } catch (_) {}
}
function onetPlayGolfRim() {
  const ctx=onetGetArcadeAudioContext();if(!ctx)return;
  try{const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime;o.type='sine';o.frequency.setValueAtTime(520,t);o.frequency.exponentialRampToValueAtTime(190,t+.09);g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.0001,t+.11);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+.12);}catch(_){}
}

function golfPointerUp(event) {
  const g = activeGolfGame;
  if (!g?.dragging || event.pointerId !== g.pointerId) return;
  if (event.cancelable) event.preventDefault();
  g.pointer = golfCanvasPoint(event);
  const dx = g.ball.x-g.pointer.x, dy = g.ball.y-g.pointer.y;
  const length = Math.hypot(dx,dy);
  const power = Math.min(13, length*.105);
  if (power > .65) {
    g.velocity = {x:dx/Math.max(1,length)*power,y:dy/Math.max(1,length)*power};
    onetPlayGolfHit(power/13);
    g.strokes++;
    g.overlay.querySelector('#golf-strokes').textContent = String(g.strokes);
    g.overlay.querySelector('#golf-aim-hint').textContent = 'Мяч в движении…';
  }
  g.dragging = false;
  g.pointer = null;
  g.pointerId = null;
  drawGolfCourse();
}
// Системная отмена касания не должна превращаться в удар.
function golfPointerCancel(event) {
  const g = activeGolfGame;
  if (!g?.dragging || event.pointerId !== g.pointerId) return;
  g.dragging = false;
  g.pointer = null;
  g.pointerId = null;
  drawGolfCourse();
}
function drawGolfCourse() {
  const g = activeGolfGame;
  if (!g) return;
  const canvas = g.overlay.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const course = g.course;
  ctx.clearRect(0,0,360,560);
  const grass = ctx.createLinearGradient(0,0,360,560);
  grass.addColorStop(0,'#2c8050'); grass.addColorStop(.52,'#3c9a5d'); grass.addColorStop(1,'#246c45');
  ctx.fillStyle = '#183d2b'; ctx.fillRect(0,0,360,560);
  ctx.fillStyle = grass; ctx.fillRect(18,18,324,524);
  ctx.save();
  ctx.globalAlpha=.075; ctx.fillStyle='#d9f3c9';
  for(let y=24;y<540;y+=44){ctx.fillRect(20,y,320,18);}
  ctx.globalAlpha=.13; ctx.strokeStyle='#e7ffe8'; ctx.lineWidth=1;
  for(let x=34;x<340;x+=26){ctx.beginPath();ctx.moveTo(x,20);ctx.lineTo(x,540);ctx.stroke();}
  ctx.restore();
  ctx.save();ctx.shadowColor='rgba(0,0,0,.2)';ctx.shadowBlur=12;ctx.shadowOffsetY=3;
  ctx.strokeStyle='rgba(255,255,255,.7)';ctx.lineWidth=2.5;ctx.strokeRect(18,18,324,524);ctx.restore();
  course.obstacles.forEach(o=>{
    ctx.save();ctx.shadowColor='rgba(8,35,20,.35)';ctx.shadowBlur=10;ctx.shadowOffsetY=4;
    const stone=ctx.createRadialGradient(o.x-o.r*.32,o.y-o.r*.38,2,o.x,o.y,o.r);
    stone.addColorStop(0,'#e3d6b3');stone.addColorStop(.62,'#b9a77f');stone.addColorStop(1,'#887958');
    ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,Math.PI*2);ctx.fillStyle=stone;ctx.fill();
    ctx.shadowColor='transparent';ctx.strokeStyle='rgba(255,245,213,.72)';ctx.lineWidth=2.5;ctx.stroke();ctx.restore();
  });
  const hole=course.hole;
  ctx.save();ctx.beginPath();ctx.ellipse(hole[0],hole[1]+3,18,11,0,0,Math.PI*2);ctx.fillStyle='rgba(8,25,17,.32)';ctx.fill();
  ctx.beginPath();ctx.arc(hole[0],hole[1],14,0,Math.PI*2);ctx.fillStyle='#10251b';ctx.fill();
  ctx.beginPath();ctx.arc(hole[0],hole[1],9,0,Math.PI*2);ctx.strokeStyle='rgba(255,255,255,.16)';ctx.lineWidth=2;ctx.stroke();
  ctx.beginPath();ctx.moveTo(hole[0],hole[1]-2);ctx.lineTo(hole[0],hole[1]-48);ctx.strokeStyle='#f4f4f4';ctx.lineWidth=2.5;ctx.stroke();
  ctx.beginPath();ctx.moveTo(hole[0]+1,hole[1]-47);ctx.lineTo(hole[0]+27,hole[1]-39);ctx.lineTo(hole[0]+1,hole[1]-30);ctx.closePath();
  const flag=ctx.createLinearGradient(hole[0],hole[1]-48,hole[0]+27,hole[1]-30);flag.addColorStop(0,'#fff');flag.addColorStop(1,'#d7e8d9');ctx.fillStyle=flag;ctx.fill();ctx.restore();
  const b=g.ball;
  if(g.dragging&&g.pointer){
    const dx=b.x-g.pointer.x, dy=b.y-g.pointer.y;
    const distance=Math.hypot(dx,dy);
    const nx=dx/Math.max(1,distance), ny=dy/Math.max(1,distance);
    const power=Math.min(13,distance*.105);
    const ratio=Math.min(1,power/13);
    const aimColor=ratio<.34?'#45e28a':ratio<.68?'#ffd34e':'#ff625e';
    const arrowLength=38+ratio*55;
    const tipX=b.x+nx*arrowLength, tipY=b.y+ny*arrowLength;
    const wing=10+ratio*2.5;
    ctx.save();
    ctx.shadowColor=aimColor;ctx.shadowBlur=12;
    ctx.strokeStyle=aimColor;ctx.fillStyle=aimColor;ctx.lineWidth=4.5;
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(b.x+nx*13,b.y+ny*13);ctx.lineTo(tipX,tipY);ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX,tipY);
    ctx.lineTo(tipX-nx*16-ny*wing,tipY-ny*16+nx*wing);
    ctx.lineTo(tipX-nx*16+ny*wing,tipY-ny*16-nx*wing);
    ctx.closePath();ctx.fill();
    ctx.restore();
    const label=ratio<.34?'СЛАБО':ratio<.68?'СРЕДНЕ':'СИЛЬНО';
    const labelX=Math.max(54,Math.min(306,tipX));
    const labelY=Math.max(34,Math.min(520,tipY-22));
    ctx.save();ctx.font='800 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    const labelWidth=ctx.measureText(label).width+18;
    ctx.fillStyle='rgba(7,25,16,.82)';
    ctx.beginPath();ctx.roundRect(labelX-labelWidth/2,labelY-10,labelWidth,20,10);ctx.fill();
    ctx.strokeStyle=aimColor;ctx.lineWidth=1.2;ctx.stroke();
    ctx.fillStyle='#fff';ctx.fillText(label,labelX,labelY+.5);ctx.restore();
    ctx.beginPath();ctx.arc(b.x,b.y,14+ratio*7,0,Math.PI*2);
    ctx.strokeStyle=aimColor;ctx.lineWidth=2.5;ctx.stroke();
  }
  ctx.save();ctx.beginPath();ctx.ellipse(b.x+2,b.y+5,b.r*1.05,b.r*.72,0,0,Math.PI*2);ctx.fillStyle='rgba(5,25,15,.3)';ctx.fill();
  const ballPaint=ctx.createRadialGradient(b.x-3,b.y-4,1,b.x,b.y,b.r+2);ballPaint.addColorStop(0,'#fff');ballPaint.addColorStop(1,'#cbd7d0');
  ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,Math.PI*2);ctx.fillStyle=ballPaint;ctx.fill();ctx.strokeStyle='rgba(255,255,255,.9)';ctx.lineWidth=1.5;ctx.stroke();
  ctx.beginPath();ctx.arc(b.x-2.5,b.y-2.5,2,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.restore();
}
function golfAnimate() {
  const g=activeGolfGame;
  if(!g||g.completed)return;
  const b=g.ball, v=g.velocity, course=g.course;
  let moving=false;
  if(Math.hypot(v.x,v.y)>.08){
    moving=true;b.x+=v.x;b.y+=v.y;v.x*=.986;v.y*=.986;
    if(b.x<27||b.x>333){v.x*=-.78;b.x=Math.max(27,Math.min(333,b.x));}
    if(b.y<27||b.y>533){v.y*=-.78;b.y=Math.max(27,Math.min(533,b.y));}
    course.obstacles.forEach(o=>{const dx=b.x-o.x,dy=b.y-o.y,d=Math.hypot(dx,dy),min=b.r+o.r;if(d<min&&d>0){const nx=dx/d,ny=dy/d,dot=v.x*nx+v.y*ny;v.x=(v.x-2*dot*nx)*.78;v.y=(v.y-2*dot*ny)*.78;b.x=o.x+nx*min;b.y=o.y+ny*min;if(Math.hypot(v.x,v.y)>.8)onetPlayGolfRim();}});
    if(Math.hypot(b.x-course.hole[0],b.y-course.hole[1])<13&&Math.hypot(v.x,v.y)<2.1){onetPlayGolfRim();finishGolfLevel();return;}
  }
  if(!moving&&Math.hypot(v.x,v.y)<=.08){v.x=0;v.y=0;}
  const timeNode=g.overlay.querySelector('#golf-time');
  if(timeNode) timeNode.textContent=golfFormatSeconds(Math.max(0,Math.floor((Date.now()-g.levelStartedAt)/1000)));
  drawGolfCourse();
  g.raf=requestAnimationFrame(golfAnimate);
}
function golfFormatSeconds(seconds) { const m=Math.floor(seconds/60),s=seconds%60;return m+':'+String(s).padStart(2,'0');}
function finishGolfLevel() {
  const g=activeGolfGame;
  if(!g||g.completed)return;
  g.completed=true;
  const seconds=Math.max(1,Math.round((Date.now()-g.levelStartedAt)/1000));
  const speedBonus=Math.max(0,Math.round((40-seconds)*.8));
  const accuracyPenalty=Math.max(0,g.strokes-1)*18;
  const points=Math.max(10,Math.round(100+speedBonus-accuracyPenalty));
  g.total+=points;
  g.levels.push({points,strokes:g.strokes,seconds});
  g.overlay.querySelector('#golf-total-score').textContent=g.total+' очков';
  g.overlay.querySelector('#golf-hole-points').textContent='+'+points;
  g.overlay.querySelector('#golf-aim-hint').textContent='Попадание! Отличный удар.';
  const next=g.overlay.querySelector('#golf-next-button');
  next.hidden=false;
  next.textContent=g.level===2?'Завершить игру':'Следующее поле';
  g.overlay.querySelectorAll('.golf-level-progress i').forEach((el,i)=>el.classList.toggle('done',i<=g.level));
}
async function advanceGolfLevel() {
  const g=activeGolfGame;
  if(!g||!g.completed)return;
  if(g.level<2){g.level++;startGolfLevel();return;}
  const result={points:g.total,levels:g.levels,completedAt:new Date().toISOString()};
  const gameId=g.gameId;
  const state=golfChallengeStates.get(gameId);
  closeGolfGame();
  try{
    await sendGolfEvent({type:'result',gameId,playerId:String(myProfile.id),result});
    void saveGameBest('golf', result.points);
    if(state){state.results[String(myProfile.id)]=result;renderGolfChallenge(state);}
    showOnetToast('Игра завершена','Твой результат: '+result.points+' очков.');
  }catch(error){
    console.error('Сохранение результата гольфа:',error);
    showOnetToast('Не удалось сохранить результат',error.message||'Попробуй ещё раз.');
  }
}

function parsePhotoExchangeEvent(content) {
  if (typeof content !== 'string' || !content.startsWith(ONET_PHOTO_EXCHANGE_PREFIX)) return null;
  try {
    const payload = JSON.parse(content.slice(ONET_PHOTO_EXCHANGE_PREFIX.length));
    return payload && typeof payload === 'object' ? payload : null;
  } catch (error) {
    console.warn('Некорректное событие обмена фото:', error);
    return null;
  }
}

function openPhotoViewer(source) {
  if (!source) return;
  const viewer = document.getElementById('photo-viewer');
  const image = document.getElementById('photo-viewer-image');
  if (!viewer || !image) return;
  image.src = source;
  viewer.classList.add('show');
  document.body.classList.add('photo-viewer-open');
}

function closePhotoViewer() {
  const viewer = document.getElementById('photo-viewer');
  const image = document.getElementById('photo-viewer-image');
  if (viewer) viewer.classList.remove('show');
  if (image) image.removeAttribute('src');
  document.body.classList.remove('photo-viewer-open');
}

function createExchangeLock() {
  const lock = document.createElement('span');
  lock.className = 'exchange-lock';
  lock.innerHTML = '<span class="exchange-lock-shackle"></span><span class="exchange-lock-body"></span>';
  return lock;
}

function renderPhotoExchangeSlot(slot, label, filePath, isOwn, exchangeId, ready) {
  if (!slot) return;
  slot.replaceChildren();

  const heading = document.createElement('div');
  heading.className = 'photo-exchange-slot-label';
  heading.textContent = label;
  slot.appendChild(heading);

  const photoArea = document.createElement('div');
  photoArea.className = 'photo-exchange-photo-area';

  if (filePath) {
    const image = document.createElement('img');
    image.className = 'photo-exchange-image' + (ready ? '' : ' is-blurred');
    image.alt = ready ? label : 'Фото скрыто до завершения обмена';
    image.loading = 'lazy';
    image.decoding = 'async';
    photoArea.appendChild(image);
    loadPrivateChatPhoto(image, filePath);
    if (ready) {
      image.addEventListener('click', () => {
        if (image.getAttribute('src')) openPhotoViewer(image.src);
      });
    }
  } else if (isOwn) {
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'photo-exchange-add';
    addButton.setAttribute('aria-label', 'Добавить своё фото');
    addButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    addButton.addEventListener('click', () => {
      if (!photoExchangeInput) return;
      photoExchangeInput.dataset.exchangeId = exchangeId;
      photoExchangeInput.click();
    });
    photoArea.appendChild(addButton);
  } else {
    photoArea.appendChild(createExchangeLock());
  }

  slot.appendChild(photoArea);
}

function renderPhotoExchangeState(state) {
  if (!state || !state.card || !myProfile) return;

  const meId = String(myProfile.id);
  const otherId = String(state.creatorId) === meId
    ? String(state.partnerId)
    : String(state.creatorId);
  const ownPath = state.photos[meId] || null;
  const partnerPath = state.photos[otherId] || null;
  const ready = Boolean(ownPath && partnerPath);

  const note = state.card.querySelector('.photo-exchange-note');
  if (note) {
    note.textContent = ready
      ? 'Оба участника добавили фотографии. Теперь их можно посмотреть.'
      : 'Пока оба пользователя не добавят фото, посмотреть их нельзя.';
  }

  renderPhotoExchangeSlot(
    state.card.querySelector('[data-slot="own"]'),
    'Ваше фото',
    ownPath,
    true,
    state.exchangeId,
    ready
  );
  renderPhotoExchangeSlot(
    state.card.querySelector('[data-slot="partner"]'),
    'Фото собеседника',
    partnerPath,
    false,
    state.exchangeId,
    ready
  );

}

function showPhotoExchangeReadyNotice(state, eventAnchor) {
  if (!state || state.readyNotice) return;
  const meId = String(myProfile?.id || '');
  const otherId = String(state.creatorId) === meId
    ? String(state.partnerId)
    : String(state.creatorId);

  if (!state.photos[meId] || !state.photos[otherId]) return;

  const notice = document.createElement('div');
  notice.className = 'message system photo-exchange-ready';
  notice.dataset.exchangeReady = state.exchangeId;
  notice.textContent = 'Оба пользователя добавили фото. Фотографии можно посмотреть.';

  // Ставим уведомление после сообщения, которым добавили второе фото,
  // а не возле старой карточки обмена.
  if (eventAnchor?.parentNode) {
    eventAnchor.insertAdjacentElement('afterend', notice);
  } else {
    messagesDiv.appendChild(notice);
  }
  state.readyNotice = notice;
}

function handlePhotoExchangeMessage(message, event, eventAnchor) {
  if (!event || !event.exchangeId) return;
  const exchangeId = String(event.exchangeId);
  let state = photoExchangeStates.get(exchangeId);

  if (event.type === 'offer') {
    if (!state) {
      state = {
        exchangeId,
        creatorId: String(event.creatorId || message.sender_id),
        creatorName: String(event.creatorName || message.username || 'Пользователь'),
        partnerId: String(event.partnerId || ''),
        partnerName: String(event.partnerName || 'Собеседник'),
        photos: {},
        card: null,
        readyNotice: null
      };
      photoExchangeStates.set(exchangeId, state);
    }

    if (!state.card) {
      const intro = document.createElement('div');
      intro.className = 'message system photo-exchange-intro';
      intro.textContent = state.creatorId === String(myProfile?.id)
        ? 'Вы предложили обмен фотографиями'
        : state.creatorName + ' предложил(а) вам обмен фотографиями';
      messagesDiv.appendChild(intro);

      const card = document.createElement('section');
      card.className = 'photo-exchange-card';
      card.dataset.exchangeId = exchangeId;
      card.innerHTML =
        '<div class="photo-exchange-title">Обмен фотографиями</div>' +
        '<div class="photo-exchange-note">Пока оба пользователя не добавят фото, посмотреть их нельзя.</div>' +
        '<div class="photo-exchange-columns">' +
          '<div class="photo-exchange-slot" data-slot="own"></div>' +
          '<div class="photo-exchange-slot" data-slot="partner"></div>' +
        '</div>';
      messagesDiv.appendChild(card);
      state.card = card;
    }

    renderPhotoExchangeState(state);
  } else if (event.type === 'photo') {
    if (!state) return;
    const uploaderId = String(event.uploaderId || message.sender_id || '');
    const photoPath = String(event.photoPath || '');
    if (uploaderId && photoPath) {
      state.photos[uploaderId] = photoPath;
      renderPhotoExchangeState(state);
      showPhotoExchangeReadyNotice(state, eventAnchor);
    }
  }
}

async function startPhotoExchange() {
  if (!myProfile) return;
  if (!currentChatId || currentChatId === 'global' || !currentPartnerId) {
    showOnetToast('Обмен фото', 'Эта функция доступна только в личном чате.');
    return;
  }

  const exchangeId = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : 'exchange-' + Date.now() + '-' + Math.random().toString(36).slice(2);

  const payload = {
    type: 'offer',
    exchangeId,
    creatorId: String(myProfile.id),
    creatorName: String(myProfile.name || 'Пользователь'),
    partnerId: String(currentPartnerId),
    partnerName: String(currentPartnerName || currentPartnerId)
  };

  try {
    const { data, error } = await db.from('messages').insert([{
      username: myProfile.name,
      content: ONET_PHOTO_EXCHANGE_PREFIX + JSON.stringify(payload),
      chat_id: String(currentChatId),
      sender_id: String(myProfile.id)
    }]).select().single();

    if (error) throw error;
    if (data && String(currentChatId) === String(data.chat_id)) addMessageToScreen(data);
    if (data?.id && Number(data.id) > Number(lastMessageId)) lastMessageId = Number(data.id);
    if (attachmentMenu) attachmentMenu.classList.remove('show');
  } catch (error) {
    console.error('Предложение обмена фото:', error);
    showOnetToast('Не удалось предложить обмен', error.message || 'Попробуйте ещё раз.');
  }
}

async function uploadPhotoExchangePhoto(exchangeId, file) {
  if (!file || !exchangeId || !myProfile) return;
  if (!file.type || !file.type.startsWith('image/')) {
    showOnetToast('Не удалось добавить фото', 'Выберите файл изображения.');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    showOnetToast('Слишком большой файл', 'Фото должно быть не больше 10 МБ.');
    return;
  }

  const targetChatId = String(currentChatId);
  let uploadedPath = null;

  try {
    const { data: userData, error: userError } = await db.auth.getUser();
    if (userError || !userData?.user?.id) throw new Error('Нужно заново войти в аккаунт.');

    const extension = (file.name.split('.').pop() || 'jpg')
      .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'jpg';
    const randomPart = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : Math.random().toString(36).slice(2);
    uploadedPath = targetChatId + '/' + userData.user.id + '/' +
      Date.now() + '-' + randomPart + '.' + extension;

    const storage = db.storage.from('chat-photos');
    const { error: uploadError } = await storage.upload(uploadedPath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type
    });
    if (uploadError) throw uploadError;

    const payload = {
      type: 'photo',
      exchangeId: String(exchangeId),
      uploaderId: String(myProfile.id),
      photoPath: uploadedPath
    };
    const { data, error } = await db.from('messages').insert([{
      username: myProfile.name,
      content: ONET_PHOTO_EXCHANGE_PREFIX + JSON.stringify(payload),
      chat_id: targetChatId,
      sender_id: String(myProfile.id)
    }]).select().single();

    if (error) throw error;
    if (data && String(currentChatId) === targetChatId) addMessageToScreen(data);
    if (data?.id && String(currentChatId) === targetChatId &&
        Number(data.id) > Number(lastMessageId)) lastMessageId = Number(data.id);
  } catch (error) {
    if (uploadedPath) {
      await db.storage.from('chat-photos').remove([uploadedPath]).catch(() => {});
    }
    console.error('Загрузка фото для обмена:', error);
    showOnetToast('Не удалось загрузить фото', error.message || 'Попробуйте ещё раз.');
  } finally {
    if (photoExchangeInput) {
      photoExchangeInput.value = '';
      delete photoExchangeInput.dataset.exchangeId;
    }
  }
}

async function loadPrivateChatPhoto(imageElement, filePath) {
  try {
    const { data, error } = await db.storage.from('chat-photos').createSignedUrl(filePath, 86400);

    if (error || !data?.signedUrl) {
      throw error || new Error('Не удалось создать ссылку на фото.');
    }

    imageElement.src = data.signedUrl;
  } catch (error) {
    console.warn('Загрузка фотографии:', error);
    imageElement.alt = 'Не удалось загрузить фото';
    imageElement.classList.add('photo-load-error');
  }
}

function onetEnsureChatDayDivider(createdAt) {
  if (!messagesDiv) return;
  const date = new Date(createdAt || Date.now());
  if (Number.isNaN(date.getTime())) return;
  const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  let previousKey = '';
  for (let i = messagesDiv.children.length - 1; i >= 0; i--) {
    const child = messagesDiv.children[i];
    if (child.classList?.contains('chat-day-divider')) {
      previousKey = child.dataset.dayKey || '';
      break;
    }
  }
  if (previousKey === key) return;
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const localKey = value => [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
  let label;
  if (key === localKey(today)) label = 'Сегодня';
  else if (key === localKey(yesterday)) label = 'Вчера';
  else {
    label = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) }).format(date);
  }
  const divider = document.createElement('div');
  divider.className = 'chat-day-divider';
  divider.dataset.dayKey = key;
  divider.setAttribute('role', 'separator');
  divider.textContent = label;
  messagesDiv.appendChild(divider);
}

function addMessageToScreen(msg, isNew = false) {
  onetEnsureHeartClip();
  if (!messagesDiv || document.querySelector(`[data-msg-id="${msg.id}"]`)) return;
  onetEnsureChatDayDivider(msg.created_at);

  const beatEvent = parseBeatEvent(msg.content);
  if (beatEvent) {
    const marker = document.createElement('span'); marker.hidden = true; marker.dataset.msgId = msg.id; messagesDiv.appendChild(marker);
    handleBeatMessage(msg, beatEvent); messagesDiv.scrollTop = messagesDiv.scrollHeight; return;
  }

  const yellowEvent=parseYellowEvent(msg.content);if(yellowEvent){const marker=document.createElement('span');marker.hidden=true;marker.dataset.msgId=msg.id;messagesDiv.appendChild(marker);handleYellowMessage(msg,yellowEvent);messagesDiv.scrollTop=messagesDiv.scrollHeight;return;}

  const odintsovoEvent = parseOdintsovoEvent(msg.content);
  if (odintsovoEvent) { const marker=document.createElement('span');marker.hidden=true;marker.dataset.msgId=msg.id;messagesDiv.appendChild(marker);handleOdintsovoMessage(msg,odintsovoEvent);messagesDiv.scrollTop=messagesDiv.scrollHeight;return; }

  const raceEvent = parseRaceEvent(msg.content);
  if (raceEvent) {
    const marker = document.createElement('span'); marker.hidden = true; marker.dataset.msgId = msg.id; messagesDiv.appendChild(marker);
    handleRaceMessage(msg, raceEvent); messagesDiv.scrollTop = messagesDiv.scrollHeight; return;
  }

  const golfEvent = parseGolfEvent(msg.content);
  if (golfEvent) {
    const marker = document.createElement('span');
    marker.hidden = true;
    marker.dataset.msgId = msg.id;
    messagesDiv.appendChild(marker);
    handleGolfMessage(msg, golfEvent);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
    return;
  }

  const exchangeEvent = parsePhotoExchangeEvent(msg.content);
  if (exchangeEvent) {
    const marker = document.createElement('span');
    marker.hidden = true;
    marker.dataset.msgId = msg.id;
    messagesDiv.appendChild(marker);
    handlePhotoExchangeMessage(msg, exchangeEvent, marker);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
    return;
  }

  const msgElement = document.createElement('div');
  msgElement.dataset.msgId = msg.id;

  if (msg.username === 'Система') {
    msgElement.classList.add('message', 'system');
    msgElement.textContent = msg.content || '';
  } else {
    const photoPath = getPhotoPath(msg.content);
    const audioPath = getAudioPath(msg.content);
    const videoNotePath = getVideoNotePath(msg.content);

    msgElement.classList.add('message');

    if (photoPath) msgElement.classList.add('photo-message');
    if (audioPath) msgElement.classList.add('audio-message');
    if (videoNotePath) msgElement.classList.add('video-note-message');

    if (String(msg.sender_id) === String(myProfile?.id) || msg.username === myProfile?.name) {
      msgElement.classList.add('own');
    }

    msgElement.addEventListener('touchstart', handleTouchStart, { passive: true });
    msgElement.addEventListener('touchmove', handleTouchMove, { passive: true });
    msgElement.addEventListener('touchend', handleTouchEnd, { passive: true });
    msgElement.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    msgElement.addEventListener('contextmenu', event => { event.preventDefault(); openMessageActions(msgElement, msg.id); });
    msgElement.addEventListener('dblclick', () => setReply(msg));

    const swipeIndicator = document.createElement('span');
    swipeIndicator.className = 'reply-swipe-indicator';
    swipeIndicator.setAttribute('aria-hidden', 'true');
    swipeIndicator.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v1"/></svg>';
    msgElement.appendChild(swipeIndicator);

    const sender = document.createElement('div');
    sender.className = 'sender';
    const senderName = document.createElement('span');
    senderName.textContent = msg.username || 'Пользователь';
    sender.appendChild(senderName);
    msgElement.appendChild(sender);

    if (msg.reply_text) {
      const quote = document.createElement('div');
      quote.className = 'reply-quote';
      quote.textContent = msg.reply_text;
      msgElement.appendChild(quote);
    }

    if (photoPath) {
      const image = document.createElement('img');
      image.className = 'message-photo';
      image.alt = 'Фотография';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.classList.add('openable-photo');
      image.addEventListener('click', () => {
        if (image.src) openPhotoViewer(image.src);
      });
      msgElement.appendChild(image);

      loadPrivateChatPhoto(image, photoPath);
    } else if (videoNotePath) {
      const video = document.createElement('video');
      video.className = 'onet-video-note shape-' + (msg.video_shape || 'circle');
      // Use the native inline controls on iOS: Safari reliably starts playback
      // from its own play control, while the clip remains non-looping.
      video.controls = true;
      video.loop = false;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'metadata';
      video.setAttribute('aria-label', 'Видеокружок');
      video.addEventListener('ended', () => { video.currentTime = 0; });
      video.addEventListener('error', () => {
        console.warn('Ошибка воспроизведения видеокружка:', video.error);
        showOnetToast('Не удалось воспроизвести видеокружок', 'Попробуй открыть его ещё раз.');
      });
      msgElement.appendChild(video);
      db.storage.from('chat-voice').createSignedUrl(videoNotePath, 86400).then(({data,error}) => {
        if (!error && data?.signedUrl) video.src = data.signedUrl;
        else showOnetToast('Не удалось загрузить видеокружок', 'Проверь хранилище chat-voice.');
      }).catch(error => console.warn('Загрузка видеокружка:', error));
    } else if (audioPath) {
      const player = document.createElement('div');
      player.className = 'onet-voice-player';
      player.innerHTML = '<button class="voice-play-button" type="button" aria-label="Воспроизвести"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"></path></svg></button><div class="voice-player-main"><div class="voice-player-wave" aria-hidden="true">' +
        Array.from({length: 30}, (_, i) => '<i style="--bar:' + ((i * 7) % 9 + 3) + '"></i>').join('') +
        '</div><div class="voice-player-meta"><span class="voice-player-current">0:00</span><span class="voice-player-duration">Голосовое</span></div></div>';
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.setAttribute('playsinline', '');
      player.appendChild(audio);
      const play = player.querySelector('.voice-play-button');
      const current = player.querySelector('.voice-player-current');
      const duration = player.querySelector('.voice-player-duration');
      const bars = [...player.querySelectorAll('.voice-player-wave i')];
      play.addEventListener('click', async () => {
        if (audio.paused) {
          try {
            document.querySelectorAll('.onet-voice-player audio').forEach(other => {
              if (other !== audio) other.pause();
            });
            await audio.play();
          } catch (error) { console.warn('Воспроизведение голосового:', error); }
        } else audio.pause();
      });
      audio.addEventListener('loadedmetadata', () => { duration.textContent = onetVoiceFormatTime(audio.duration); });
      audio.addEventListener('timeupdate', () => {
        current.textContent = onetVoiceFormatTime(audio.currentTime);
        const progress = audio.duration ? audio.currentTime / audio.duration : 0;
        bars.forEach((bar, i) => bar.classList.toggle('played', i / bars.length <= progress));
      });
      audio.addEventListener('play', () => {
        play.classList.add('is-playing');
        play.setAttribute('aria-label', 'Пауза');
        play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM14 5h4v14h-4z"></path></svg>';
      });
      audio.addEventListener('pause', () => {
        play.classList.remove('is-playing');
        play.setAttribute('aria-label', 'Воспроизвести');
        play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"></path></svg>';
      });
      audio.addEventListener('ended', () => { audio.currentTime = 0; });
      player.querySelector('.voice-player-wave').addEventListener('click', event => {
        if (!audio.duration) return;
        const rect = event.currentTarget.getBoundingClientRect();
        audio.currentTime = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * audio.duration;
      });
      msgElement.appendChild(player);
      loadVoiceAudio(audio, audioPath);
    } else {
      const textContent = document.createElement('div');
      textContent.className = 'message-text';
      textContent.textContent = msg.content || '';
      msgElement.appendChild(textContent);
    }

    // Время относится к самому сообщению, а не к цитате ответа.
    const messageTime = formatMessageTime(msg.created_at);
    if (messageTime) {
      const timeElement = document.createElement('span');
      timeElement.className = 'time';
      timeElement.textContent = messageTime;
      msgElement.appendChild(timeElement);
    }

    if (isNew && msg.username !== myProfile?.name) {
      messageCount++;
      updateTitle();

      if (document.hidden) document.title = '(1) Новое сообщение | ONet';
    }
  }

  messagesDiv.appendChild(msgElement);

  // Запускаем анимацию после добавления элемента в DOM, чтобы Safari
  // гарантированно проигрывал её для входящих и исходящих сообщений.
  if (typeof msgElement.animate === 'function') {
    msgElement.style.animation = 'none';
    msgElement.animate(
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0) scale(0.965)', filter: 'blur(3px)' },
        { opacity: 1, transform: 'translate3d(0, -2px, 0) scale(1.008)', filter: 'blur(0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', filter: 'blur(0)' }
      ],
      {
        duration: msgElement.classList.contains('system') ? 560 : 720,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'both'
      }
    );
  }

  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function formatMessageTime(createdAt) {
  if (!createdAt) return '';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}
function getCachedVoiceTranscript(content) {
  const path = getAudioPath(content);
  if (!path) return '';
  try { return localStorage.getItem('onet_voice_transcript_' + path) || ''; } catch (_) { return ''; }
}

function formatReplyPreview(target) {
  const usernameParts = String(target?.username || 'Пользователь').split(':').map(function(part) { return part.trim(); }).filter(Boolean);
  const username = usernameParts[usernameParts.length - 1] || 'Пользователь';
  const rawContent = String(target?.content || '');
  const transcript = String(target?.voice_transcript || getCachedVoiceTranscript(rawContent) || '');
  const content = isPhotoMessage(rawContent) ? 'Фото' :
    getAudioPath(rawContent) ? (transcript ? 'Голосовое: ' + transcript : 'Голосовое сообщение') :
    getVideoNotePath(rawContent) ? 'Видеокружок' : rawContent.replace(/\s+/g, ' ').trim();
  const limit = transcript ? 120 : 20;
  return username + ': ' + content.substring(0, limit) + (content.length > limit ? '...' : '');
}
let onetVideoRecorder = null;
let onetVideoStream = null;
let onetVideoChunks = [];
let onetVideoStartedAt = 0;
let onetVideoBusy = false;
let onetVideoCancelled = false;
let onetVideoSwitching = false;
let onetVideoNextStream = null;
let onetVideoLightOn = false;
let onetVideoShape = (() => { try { return localStorage.getItem('onet_video_shape_v1') || 'circle'; } catch (_) { return 'circle'; } })();
const onetVideoShapes = ['circle','square','heart'];

function onetEnsureHeartClip() {
  if (document.getElementById('onet-heart-clip-defs')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'onet-heart-clip-defs';
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
  svg.innerHTML = '<defs><clipPath id="onet-heart-clip" clipPathUnits="objectBoundingBox"><path d="M .5 .94 C .43 .87 .05 .57 .05 .31 C .05 .14 .18 .04 .32 .07 C .41 .08 .47 .15 .5 .24 C .53 .15 .59 .08 .68 .07 C .82 .04 .95 .14 .95 .31 C .95 .57 .57 .87 .5 .94 Z"/></clipPath></defs>';
  document.body.appendChild(svg);
}

function onetVideoShapeChanged(value) {
  onetVideoShape = onetVideoShapes.includes(value) ? value : 'circle';
  try { localStorage.setItem('onet_video_shape_v1', onetVideoShape); } catch (_) {}
  const stage = document.getElementById('onet-video-stage');
  const preview = stage?.querySelector('.onet-video-live-preview');
  if (preview) {
    preview.className = 'onet-video-live-preview shape-' + onetVideoShape;
    preview.classList.remove('shape-enter');
    void preview.offsetWidth;
    preview.classList.add('shape-enter');
    window.setTimeout(() => preview.classList.remove('shape-enter'), 260);
  }
  stage?.querySelectorAll('[data-video-shape]').forEach(button => button.classList.toggle('active', button.dataset.videoShape === onetVideoShape));
}

function onetVideoAttachRecorderHandlers(recorder) {
  recorder.addEventListener('dataavailable', event => { if (event.data?.size) onetVideoChunks.push(event.data); });
  recorder.addEventListener('stop', async () => {
    if (onetVideoSwitching) {
      onetVideoSwitching = false;
      onetVideoStream?.getTracks().forEach(track => track.stop());
      onetVideoStream = onetVideoNextStream;
      onetVideoNextStream = null;
      const preview = document.querySelector('#onet-video-stage .onet-video-live-preview video');
      if (preview && onetVideoStream) {
        preview.srcObject = onetVideoStream;
        const facing = onetVideoStream.getVideoTracks()[0]?.getSettings?.().facingMode || 'user';
        preview.style.transform = facing === 'environment' ? 'none' : 'scaleX(-1)';
        preview.play().catch(()=>{});
      }
      try {
        const types=['video/mp4','video/webm;codecs=vp8,opus','video/webm'];
        const mime=types.find(type=>MediaRecorder.isTypeSupported(type)) || '';
        onetVideoRecorder=new MediaRecorder(onetVideoStream,mime?{mimeType:mime}:undefined);
        onetVideoAttachRecorderHandlers(onetVideoRecorder);
        onetVideoRecorder.start();
      } catch(error) {
        onetVideoCancelled=true;
        showOnetToast('Не удалось продолжить запись',error.message || 'Попробуй ещё раз.');
        const recorder=onetVideoRecorder;
        onetVideoRecorder=null;
        const blob=new Blob(onetVideoChunks,{type:recorder?.mimeType || 'video/mp4'});
        onetVideoChunks=[];
        onetVideoStream?.getTracks().forEach(track=>track.stop()); onetVideoStream=null;
        onetVideoStage(false); onetVideoSetUI(false);
        if(blob.size>3000) await onetVideoUpload(blob);
      }
      return;
    }
    const currentRecorder=onetVideoRecorder; onetVideoRecorder=null;
    const cancelled=onetVideoCancelled; onetVideoCancelled=false;
    const blob=new Blob(onetVideoChunks,{type:currentRecorder?.mimeType || 'video/mp4'});
    onetVideoChunks=[];
    const duration=(Date.now()-onetVideoStartedAt)/1000;
    onetVideoStream?.getTracks().forEach(track=>track.stop()); onetVideoStream=null;
    clearInterval(onetVideoTimer); onetVideoTimer=null;
    onetVideoStage(false);
    if(cancelled){onetVideoSetUI(false);return;}
    if(blob.size<3000 || duration<1){onetVideoSetUI(false);showOnetToast('Видеокружок слишком короткий','Запиши видео хотя бы одну секунду.');return;}
    await onetVideoUpload(blob);
  });
}
async function onetVideoSwitchCamera() {
  if(!onetVideoStream) return;
  try {
    const current=onetVideoStream.getVideoTracks()[0]?.getSettings()?.facingMode || 'user';
    const next=current==='environment'?'user':'environment';
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:next},width:{ideal:480},height:{ideal:480}},audio:true});
    const preview=document.querySelector('#onet-video-stage .onet-video-live-preview video');
    if(onetVideoRecorder?.state==='recording') {
      onetVideoNextStream=stream;
      onetVideoSwitching=true;
      onetVideoRecorder.stop();
    } else {
      onetVideoStream.getTracks().forEach(track=>track.stop());
      onetVideoStream=stream;
      if(preview){
        preview.srcObject=stream;
        preview.style.transform = next === 'user' ? 'scaleX(-1)' : 'none';
        preview.play().catch(()=>{});
      }
    }
  } catch(error) { showOnetToast('Не удалось переключить камеру',error.message || 'Камера недоступна.'); }
}
async function onetVideoToggleLight() {
  const button=document.querySelector('.onet-video-light-switch');
  const track=onetVideoStream?.getVideoTracks()?.[0];
  const caps=track?.getCapabilities?.() || {};
  if(caps.torch && track?.applyConstraints) {
    try {
      onetVideoLightOn=!onetVideoLightOn;
      await track.applyConstraints({advanced:[{torch:onetVideoLightOn}]});
      button?.classList.toggle('active',onetVideoLightOn);
      button?.setAttribute('aria-label',onetVideoLightOn?'Выключить вспышку':'Включить вспышку');
      return;
    } catch(_) { onetVideoLightOn=false; }
  }
  onetVideoLightOn=!onetVideoLightOn;
  document.getElementById('onet-video-stage')?.classList.toggle('ring-light-on',onetVideoLightOn);
  button?.classList.toggle('active',onetVideoLightOn);
  button?.setAttribute('aria-label',onetVideoLightOn?'Выключить подсветку':'Включить подсветку');
  showOnetToast('Подсветка лица',onetVideoLightOn?'Включена экранная подсветка.':'Подсветка выключена.');
}

function onetVideoStage(show) {
  onetEnsureHeartClip();
  let stage = document.getElementById('onet-video-stage');
  if (!show) {
    if (!stage || stage.classList.contains('is-closing')) return;
    stage.classList.add('is-closing');
    stage.setAttribute('aria-hidden', 'true');
    stage.style.pointerEvents = 'none';
    const removeStage = () => {
      if (stage.isConnected) stage.remove();
    };
    stage.addEventListener('animationend', event => {
      if (event.target === stage && stage.classList.contains('is-closing')) removeStage();
    }, { once: true });
    window.setTimeout(removeStage, 480);
    return;
  }
  if (stage) {
    if (stage.classList.contains('is-closing')) stage.remove();
    else return;
  }
  stage = document.createElement('div');
  stage.id = 'onet-video-stage';
  stage.className = 'onet-video-stage';
  stage.innerHTML = '<div class="onet-video-stage-top"></div><div class="onet-video-live-preview shape-' + onetVideoShape + '"><video autoplay muted playsinline></video></div><div class="onet-video-shape-strip"><button type="button" data-video-shape="circle" aria-label="Круг">◯</button><button type="button" data-video-shape="square" aria-label="Квадрат">□</button><button type="button" data-video-shape="heart" aria-label="Сердце">♡</button></div><div class="onet-video-stage-bottom"><div class="onet-video-control-stack"><button type="button" class="onet-video-light-switch" aria-label="Включить подсветку" title="Подсветка лица">☼</button><button type="button" class="onet-video-delete" aria-label="Удалить видео"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg></button></div><span class="onet-video-time"><i></i>0:00</span><div class="onet-video-control-stack"><button type="button" class="onet-video-camera-switch" aria-label="Переключить камеру" title="Переключить камеру">↻</button><button type="button" class="onet-video-send" aria-label="Отправить видео"><svg viewBox="0 0 24 24"><path d="M2.4 3.2a1 1 0 0 1 1.05-.16l18 8a1.05 1.05 0 0 1 0 1.92l-18 8A1 1 0 0 1 2.1 19.9l1.55-6.15 9.05-1.75-9.05-1.75L2.1 4.1a1 1 0 0 1 .3-.9Z"/></svg></button></div></div>';
  document.body.appendChild(stage);
  const preview = stage.querySelector('video');
  if (onetVideoStream) {
    preview.srcObject = onetVideoStream;
    const facing = onetVideoStream.getVideoTracks()[0]?.getSettings?.().facingMode || 'user';
    preview.style.transform = facing === 'environment' ? 'none' : 'scaleX(-1)';
    preview.play().catch(()=>{});
  }
  stage.querySelector('.onet-video-camera-switch').addEventListener('click', onetVideoSwitchCamera);
  stage.querySelector('.onet-video-light-switch').addEventListener('click', onetVideoToggleLight);
  stage.querySelector('.onet-video-delete').addEventListener('click', () => {
    onetVideoCancelled = true;
    if (onetVideoRecorder?.state === 'recording') onetVideoRecorder.stop();
    else { onetVideoStream?.getTracks().forEach(track=>track.stop()); onetVideoStream=null; onetVideoStage(false); onetVideoSetUI(false); }
  });
  stage.querySelector('.onet-video-send').addEventListener('click', () => {
    if (onetVideoRecorder?.state === 'recording') onetVideoRecorder.stop();
  });
  stage.querySelector('.onet-video-shape-strip').addEventListener('click', event => {
    const button = event.target.closest('[data-video-shape]');
    if (button) onetVideoShapeChanged(button.dataset.videoShape);
  });
  let touchX=0;
  preview.addEventListener('touchstart', event => { touchX=event.changedTouches[0].clientX; }, {passive:true});
  preview.addEventListener('touchend', event => {
    const delta=event.changedTouches[0].clientX-touchX;
    if (Math.abs(delta)>35) {
      const index=onetVideoShapes.indexOf(onetVideoShape);
      onetVideoShapeChanged(onetVideoShapes[(index+(delta>0?1:onetVideoShapes.length-1))%onetVideoShapes.length]);
    }
  }, {passive:true});
  stage.querySelectorAll('[data-video-shape]').forEach(button=>button.classList.toggle('active',button.dataset.videoShape===onetVideoShape));
  onetVideoUpdateTimer();
}

let onetVideoTimer = null;
function onetVideoUpdateTimer() {
  clearInterval(onetVideoTimer);
  const update=()=>{ const el=document.querySelector('.onet-video-time'); if(el) el.innerHTML='<i></i>'+onetVoiceFormatTime((Date.now()-onetVideoStartedAt)/1000); };
  update(); onetVideoTimer=setInterval(update,250);
}

function onetComposerRefresh() {
  const area=document.getElementById('input-area');
  const input=document.getElementById('message-input');
  if (!area || !input || area.classList.contains('composer-recording')) return;
  const hasText=!!input.value.trim();
  area.classList.toggle('composer-has-text',hasText);
}


async function onetVideoNoteToggle() {
  if (onetVideoBusy) return;
  if (onetVideoRecorder?.state === 'recording') { onetVideoRecorder.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    showOnetToast('Камера недоступна', 'Открой ONet через Safari или Chrome и разреши доступ к камере.');
    return;
  }
  try {
    onetVideoStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:480},height:{ideal:480}},audio:true});
    const types = ['video/mp4','video/webm;codecs=vp8,opus','video/webm'];
    const mime = types.find(type => MediaRecorder.isTypeSupported(type)) || '';
    onetVideoChunks = [];
    onetVideoRecorder = new MediaRecorder(onetVideoStream, mime ? {mimeType:mime} : undefined);
    onetVideoStartedAt = Date.now();
    onetVideoRecorder.addEventListener('dataavailable', event => { if (event.data?.size) onetVideoChunks.push(event.data); });
    onetVideoCancelled = false;
    onetVideoAttachRecorderHandlers(onetVideoRecorder);
    onetVideoRecorder.start();
    onetVideoSetUI(true);
    onetVideoStage(true);
  } catch(error) {
    onetVideoStream?.getTracks().forEach(track => track.stop()); onetVideoStream = null;
    onetVideoSetUI(false);
    showOnetToast('Не удалось открыть камеру', error.message || 'Проверь разрешение камеры и микрофона.');
  }
}
function onetVideoSetUI(recording) {
  const button = document.getElementById('video-note-btn');
  if (!button) return;
  button.classList.toggle('is-recording', recording);
  button.setAttribute('aria-label', 'Записать видеокружок');
}
async function onetVideoUpload(blob) {
  onetVideoBusy = true; onetVideoSetUI(true);
  try {
    const {data:userData,error:userError} = await db.auth.getUser();
    if (userError || !userData?.user?.id) throw new Error('Нужно заново войти в аккаунт.');
    const mime = blob.type || 'video/mp4';
    const ext = mime.includes('webm') ? 'webm' : 'mp4';
    const folder = currentChatId === 'global' ? 'global' : String(currentChatId);
    const filePath = folder + '/' + userData.user.id + '/' + Date.now() + '-' + (crypto.randomUUID?.() || Math.random().toString(36).slice(2)) + '.' + ext;
    const {error:uploadError} = await db.storage.from('chat-voice').upload(filePath, blob, {cacheControl:'3600',upsert:false,contentType:mime});
    if (uploadError) throw uploadError;
    const payload = {username:myProfile.name,content:ONET_VIDEO_NOTE_PREFIX + filePath,chat_id:currentChatId === 'global' ? null : currentChatId,sender_id:myProfile.id,video_shape:onetVideoShape};
    if (replyTo) { payload.reply_text = formatReplyPreview(replyTo); cancelReply(); }
    const {data,error} = await db.from('messages').insert([payload]).select().single();
    if (error) throw error;
    messageCount++; updateTitle(); addMessageToScreen(data);
    if (Number(data.id) > Number(lastMessageId)) lastMessageId = Number(data.id);
  } catch(error) {
    console.error('Отправка видеокружка:', error);
    showOnetToast('Не удалось отправить видео', error.message || 'Проверь хранилище chat-voice.');
  } finally { onetVideoBusy = false; onetVideoSetUI(false); onetVideoStage(false); }
}

let onetVoiceRecorder = null;
let onetVoiceStream = null;
let onetVoiceChunks = [];
let onetVoiceStartedAt = 0;
let onetVoiceBusy = false;
let onetVoiceCancelled = false;
let onetVoiceRecognition = null;
let onetVoiceTranscript = '';
let onetVoiceRecognitionAvailable = false;
let onetVoiceRecognitionFailed = false;
let onetVoiceRecognitionUnsupported = false;
let onetVoiceTone = (() => { try { const saved = localStorage.getItem('onet_voice_tone_v1'); return ({normal:'50',low:'10',high:'90'})[saved] || (['10','50','90'].includes(saved) ? saved : '50'); } catch (_) { return '50'; } })();
let onetVoiceToneToastTimer = null;

function onetVoiceMimeType() {
  const choices = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return choices.find(type => window.MediaRecorder && MediaRecorder.isTypeSupported(type)) || '';
}

let onetVoiceTimer = null;

function onetVoiceFormatTime(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

function onetVoiceShowToneNotice(tone) {
  const labels = { '10': 'пониженный', '50': 'обычный', '90': 'повышенный' };
  let notice = document.getElementById('voice-tone-notice');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'voice-tone-notice';
    notice.className = 'voice-tone-notice';
    document.body.appendChild(notice);
  }
  if (!notice) return;
  notice.textContent = 'Тон голоса теперь ' + (labels[tone] || 'обычный') + '.';
  notice.classList.remove('show'); void notice.offsetWidth; notice.classList.add('show');
  clearTimeout(onetVoiceToneToastTimer);
  onetVoiceToneToastTimer = setTimeout(() => notice.classList.remove('show'), 2200);
}
function onetVoiceSetTone(tone) {
  onetVoiceTone = ['10','50','90'].includes(String(tone)) ? String(tone) : '50';
  try { localStorage.setItem('onet_voice_tone_v1', onetVoiceTone); } catch (_) {}
  document.querySelectorAll('.voice-tone-option').forEach(button => {
    const active = button.dataset.tone === onetVoiceTone;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  onetVoiceShowToneNotice(onetVoiceTone);
}
function onetVoiceStartRecognition() {
  onetVoiceTranscript = '';
  onetVoiceRecognitionFailed = false;
  onetVoiceRecognitionUnsupported = false;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    onetVoiceRecognitionAvailable = false;
    onetVoiceRecognitionUnsupported = true;
    showOnetToast('Распознавание недоступно', 'В установленном Safari нет функции распознавания речи. Само голосовое всё равно запишется и отправится.');
    return;
  }
  onetVoiceRecognitionUnsupported = false;
  try {
    const recognition = new SpeechRecognition();
    onetVoiceRecognition = recognition;
    onetVoiceRecognitionAvailable = true;
    recognition.lang = 'ru-RU';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = event => {
      let finalText = '';
      for (let i = 0; i < event.results.length; i++) {
        const transcript = String(event.results[i][0]?.transcript || '').trim();
        if (event.results[i].isFinal && transcript) finalText += transcript + ' ';
      }
      if (finalText.trim()) onetVoiceTranscript = (onetVoiceTranscript + ' ' + finalText).replace(/\\s+/g,' ').trim();
      const interim = [...event.results].filter(result=>!result.isFinal).map(result=>result[0]?.transcript || '').join(' ');
      const status = document.querySelector('#voice-recording-indicator .voice-recording-time');
      if (status && interim) status.title = 'Распознано: ' + interim;
    };
    recognition.onerror = event => {
      onetVoiceRecognitionFailed = true;
      onetVoiceRecognitionAvailable = false;
      console.warn('Speech recognition error:', event.error);
    };
    recognition.onend = () => {
      if (onetVoiceRecorder?.state === 'recording' && !onetVoiceRecognitionFailed && onetVoiceRecognition === recognition) {
        try { recognition.start(); } catch (_) {}
      }
    };
    recognition.start();
  } catch(error) {
    console.warn('Распознавание речи недоступно:', error);
    onetVoiceRecognitionAvailable = false;
    onetVoiceRecognition = null;
  }
}
function onetVoiceStopRecognition() {
  const recognition = onetVoiceRecognition;
  onetVoiceRecognition = null;
  if (recognition) {
    recognition.onend = null;
    try { recognition.stop(); } catch (_) {}
  }
  return String(onetVoiceTranscript || '').replace(/\\s+/g,' ').trim();
}

function onetVoiceCancelRecording() {
  if (!onetVoiceRecorder || onetVoiceRecorder.state !== 'recording') return;
  onetVoiceCancelled = true;
  onetVoiceRecorder.stop();
}
function onetVoiceSetButton(recording, busy = false) {
  const button = document.getElementById('voice-record-btn');
  const input = document.getElementById('message-input');
  const area = document.getElementById('input-area');
  const attach = document.getElementById('attach-btn');
  const send = document.getElementById('send-btn');
  if (!button || !area) return;
  button.classList.toggle('is-recording', recording);
  button.classList.toggle('is-busy', busy);
  button.disabled = busy;
  button.setAttribute('aria-label', recording ? 'Остановить запись и отправить' : 'Записать голосовое');
  button.title = recording ? 'Остановить запись и отправить' : 'Записать голосовое';
  let cancel = document.getElementById('voice-cancel-btn');
  let tones = document.getElementById('voice-tone-selector');
  let indicator = document.getElementById('voice-recording-indicator');
  if (recording || busy) {
    if (attach) attach.classList.add('voice-ui-hidden');
    if (send) send.classList.add('voice-ui-hidden');
    document.getElementById('video-note-btn')?.classList.add('voice-ui-hidden');
    if (input) input.hidden = true;
    if (!cancel) {
      cancel = document.createElement('button');
      cancel.type = 'button'; cancel.id = 'voice-cancel-btn'; cancel.className = 'voice-cancel-btn';
      cancel.setAttribute('aria-label','Удалить запись'); cancel.title = 'Удалить запись';
      cancel.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>';
      cancel.addEventListener('click', onetVoiceCancelRecording);
      button.insertAdjacentElement('afterend', cancel);
    }
    cancel.hidden = false;
    let voiceSend = document.getElementById('voice-send-btn');
    if (!voiceSend) {
      voiceSend = document.createElement('button');
      voiceSend.type = 'button'; voiceSend.id = 'voice-send-btn'; voiceSend.className = 'voice-send-btn';
      voiceSend.setAttribute('aria-label', 'Отправить голосовое'); voiceSend.title = 'Отправить голосовое';
      voiceSend.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.4 3.2a1 1 0 0 1 1.05-.16l18 8a1.05 1.05 0 0 1 0 1.92l-18 8A1 1 0 0 1 2.1 19.9l1.55-6.15 9.05-1.75-9.05-1.75L2.1 4.1a1 1 0 0 1 .3-.9Z"/></svg>';
      voiceSend.addEventListener('click', () => { if (onetVoiceRecorder?.state === 'recording') onetVoiceRecorder.stop(); });
      area.appendChild(voiceSend);
    }
    voiceSend.hidden = false;
    if (!tones) {
      tones = document.createElement('div');
      tones.id = 'voice-tone-selector'; tones.className = 'voice-tone-selector';
      tones.innerHTML = '<button type="button" class="voice-tone-option" data-tone="10" aria-label="Низкий тон, 10 процентов">10%</button><button type="button" class="voice-tone-option" data-tone="50" aria-label="Обычный тон, 50 процентов">50%</button><button type="button" class="voice-tone-option" data-tone="90" aria-label="Высокий тон, 90 процентов">90%</button>';
      tones.addEventListener('click', event => { const option = event.target.closest('.voice-tone-option'); if (option) onetVoiceSetTone(option.dataset.tone); });
      area.appendChild(tones);
    }
    tones.hidden = false;
    tones.querySelectorAll('.voice-tone-option').forEach(option => {
      const active = option.dataset.tone === onetVoiceTone;
      option.classList.toggle('active', active); option.setAttribute('aria-pressed', String(active));
    });
    if (recording) {
      if (!indicator) {
        indicator = document.createElement('div'); indicator.id = 'voice-recording-indicator'; indicator.className = 'voice-recording-indicator';
        indicator.innerHTML = '<span class="voice-recording-dot"></span><span class="voice-recording-time">0:00</span><span class="voice-recording-wave" aria-hidden="true">' + Array.from({length:18},(_,i)=>'<i style="--bar:'+(i%5+2)+'"></i>').join('') + '</span>';
        area.insertBefore(indicator, tones);
      }
      indicator.hidden = false;
      const time = indicator.querySelector('.voice-recording-time');
      const update = () => { if (time) time.textContent = onetVoiceFormatTime((Date.now()-onetVoiceStartedAt)/1000); };
      update(); clearInterval(onetVoiceTimer); onetVoiceTimer = setInterval(update,250);
    } else if (indicator) {
      indicator.classList.add('is-uploading');
      const voiceSend = document.getElementById('voice-send-btn');
      if (voiceSend) { voiceSend.disabled = true; voiceSend.style.opacity = '.5'; }
      const time = indicator.querySelector('.voice-recording-time'); if (time) time.textContent = '…';
    }
  } else {
    clearInterval(onetVoiceTimer); onetVoiceTimer = null;
    if (indicator) indicator.remove();
    if (cancel) cancel.remove();
    document.getElementById('voice-send-btn')?.remove();
    if (tones) tones.remove();
    if (input) input.hidden = false;
    if (attach) attach.classList.remove('voice-ui-hidden');
    if (send) send.classList.remove('voice-ui-hidden');
    document.getElementById('video-note-btn')?.classList.remove('voice-ui-hidden');
    onetComposerRefresh();
  }
}
async function onetVoiceToggleRecording() {
  if (onetVoiceBusy) return;
  if (onetVoiceRecorder && onetVoiceRecorder.state === 'recording') {
    onetVoiceRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    alert('Запись голосовых не поддерживается этим браузером. Обнови Safari или Chrome.');
    return;
  }
  try {
    onetVoiceCancelled = false;
    onetVoiceTranscript = '';
    // Keep the user's previously selected voice tone.
    onetVoiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = onetVoiceMimeType();
    onetVoiceChunks = [];
    onetVoiceRecorder = new MediaRecorder(onetVoiceStream, mimeType ? { mimeType } : undefined);
    onetVoiceStartedAt = Date.now();
    onetVoiceRecorder.addEventListener('dataavailable', event => {
      if (event.data?.size) onetVoiceChunks.push(event.data);
    });
    onetVoiceRecorder.addEventListener('stop', async () => {
      const recorder = onetVoiceRecorder;
      onetVoiceRecorder = null;
      const transcript = '';
      onetVoiceStream?.getTracks().forEach(track => track.stop());
      onetVoiceStream = null;
      const cancelled = onetVoiceCancelled; onetVoiceCancelled = false;
      if (cancelled) { onetVoiceChunks = []; onetVoiceTranscript = ''; onetVoiceSetButton(false); return; }
      onetVoiceSetButton(true, true);
      const blob = new Blob(onetVoiceChunks, { type: recorder?.mimeType || 'audio/mp4' });
      onetVoiceChunks = [];
      const duration = Math.round((Date.now() - onetVoiceStartedAt) / 1000);
      if (blob.size < 1200 || duration < 1) {
        onetVoiceSetButton(false);
        showOnetToast('Голосовое слишком короткое', 'Запиши сообщение подольше.');
        return;
      }
      await onetVoiceUpload(blob, transcript);
    });
    onetVoiceRecorder.start(250);
    onetVoiceTranscript = '';
    onetVoiceSetButton(true);
  } catch (error) {
    console.error('Запись голосового:', error);
    onetVoiceStream?.getTracks().forEach(track => track.stop());
    onetVoiceStream = null;
    onetVoiceSetButton(false);
    alert('Не удалось включить микрофон: ' + (error.message || error));
  }
}

async function onetVoiceApplyTone(blob, tone) {
  if (tone === 'normal') return blob;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Offline || !Audio) return blob;
  const context = new Audio();
  try {
    const decoded = await context.decodeAudioData((await blob.arrayBuffer()).slice(0));
    const normalizedTone = ({'10':'low','50':'normal','90':'high',low:'low',normal:'normal',high:'high'})[tone] || 'normal';
    if (normalizedTone === 'normal') return blob;
    const rate = normalizedTone === 'low' ? 0.72 : 1.38;
    const offline = new Offline(decoded.numberOfChannels, Math.max(1,Math.ceil(decoded.length/rate)), decoded.sampleRate);
    const source = offline.createBufferSource(); source.buffer = decoded; source.playbackRate.value = rate;
    source.connect(offline.destination); source.start(0);
    const rendered = await offline.startRendering(), channels = rendered.numberOfChannels, samples = rendered.length;
    const buffer = new ArrayBuffer(44 + samples*channels*2), view = new DataView(buffer);
    const write = (offset,value) => { for(let i=0;i<value.length;i++) view.setUint8(offset+i,value.charCodeAt(i)); };
    write(0,'RIFF'); view.setUint32(4,36+samples*channels*2,true); write(8,'WAVE'); write(12,'fmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,channels,true);
    view.setUint32(24,rendered.sampleRate,true); view.setUint32(28,rendered.sampleRate*channels*2,true);
    view.setUint16(32,channels*2,true); view.setUint16(34,16,true); write(36,'data'); view.setUint32(40,samples*channels*2,true);
    let offset=44;
    for(let i=0;i<samples;i++) for(let ch=0;ch<channels;ch++) {
      const sample=Math.max(-1,Math.min(1,rendered.getChannelData(ch)[i]));
      view.setInt16(offset,sample<0?sample*32768:sample*32767,true); offset+=2;
    }
    return new Blob([buffer],{type:'audio/wav'});
  } finally { await context.close().catch(()=>{}); }
}

async function onetVoiceUpload(blob, transcript = '') {
  if (!myProfile) {
    onetVoiceSetButton(false);
    return;
  }
  try {
    const { data: userData, error: userError } = await db.auth.getUser();
    if (userError || !userData?.user?.id) throw new Error('Нужно заново войти в аккаунт.');
    blob = await onetVoiceApplyTone(blob, onetVoiceTone);
    const mime = blob.type || 'audio/mp4';
    const extension = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : mime.includes('mpeg') ? 'mp3' : mime.includes('wav') ? 'wav' : 'm4a';
    const randomPart = window.crypto?.randomUUID ? window.crypto.randomUUID() : Math.random().toString(36).slice(2);
    const chatFolder = currentChatId === 'global' ? 'global' : String(currentChatId);
    const filePath = `${chatFolder}/${userData.user.id}/${Date.now()}-${randomPart}.${extension}`;
    const { error: uploadError } = await db.storage.from('chat-voice').upload(filePath, blob, {
      cacheControl: '3600', upsert: false, contentType: mime
    });
    if (uploadError) throw uploadError;
    const messageData = {
      username: myProfile.name,
      content: ONET_AUDIO_PREFIX + filePath,
      chat_id: currentChatId === 'global' ? null : currentChatId,
      sender_id: myProfile.id,
      voice_transcript: String(transcript || '').trim() || null
    };
    if (replyTo) {
      messageData.reply_text = formatReplyPreview(replyTo);
      cancelReply();
    }
    const { data, error } = await db.from('messages').insert([messageData]).select().single();
    if (error) throw error;
    if (!data) throw new Error('Аудио загрузилось, но сообщение не сохранилось.');
    if (data.voice_transcript) {
      try { localStorage.setItem('onet_voice_transcript_' + filePath, data.voice_transcript); } catch (_) {}
    }
    messageCount++;
    updateTitle();
    addMessageToScreen(data);
    if (data.id > lastMessageId) lastMessageId = data.id;
    loadMessageReactions();
  } catch (error) {
    console.error('Отправка голосового:', error);
    alert('Не удалось отправить голосовое: ' + (error.message || error) + '\nПроверь SQL для хранилища chat-voice.');
  } finally {
    onetVoiceSetButton(false);
  }
}

async function sendMessage() {
  if (!messageInput || !myProfile) return;

  const content = messageInput.value.trim();
  if (!content) return;

  const msgData = {
    username: myProfile.name,
    content: content,
    chat_id: currentChatId === 'global' ? null : currentChatId,
    sender_id: myProfile.id
  };

  if (replyTo) {
    msgData.reply_text = formatReplyPreview(replyTo);
    cancelReply();
  }

  if (sendBtn) sendBtn.disabled = true;

  try {
    const { error, data } = await db.from('messages').insert([msgData]).select().single();

    if (!error && data) {
      messageInput.value = '';
      onetPlayMessageSound('sent');
      clearTimeout(typingStopTimer);
      sendTypingState(false);
      onetComposerRefresh();
      messageCount++;
      updateTitle();
      addMessageToScreen(data);
      loadMessageReactions();

      if (data.id > lastMessageId) lastMessageId = data.id;

      sendPushNotification(data);
      if (currentChatId !== 'global') void onetRefreshChatStreak(currentChatId);
    } else {
      alert('Ошибка отправки: ' + (error ? error.message : 'Неизвестно') +
        (error && error.message.includes('public.messages')
          ? '\nВ Supabase ещё не создана таблица messages. Выполните SQL из инструкции.'
          : ''));

      console.error('sendMessage error:', error);
    }
  } catch (e) {
    console.error('sendMessage:', e);
    alert('Ошибка отправки: ' + e.message);
  }

  if (sendBtn) sendBtn.disabled = false;
}

async function sendPhoto(file) {
  if (!file || !myProfile) return;

  if (!file.type || !file.type.startsWith('image/')) {
    alert('Выбери файл изображения.');
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    alert('Фото должно быть не больше 10 МБ.');
    return;
  }

  const originalAttachText = attachBtn?.textContent;

  if (attachBtn) {
    attachBtn.disabled = true;
    attachBtn.textContent = '…';
  }

  if (sendBtn) sendBtn.disabled = true;

  try {
    const { data: userData, error: userError } = await db.auth.getUser();

    if (userError || !userData?.user?.id) {
      throw new Error('Нужно заново войти в аккаунт.');
    }

    const extension = (file.name.split('.').pop() || 'jpg')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 8) || 'jpg';

    const randomPart = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : Math.random().toString(36).slice(2);

    const chatFolder = currentChatId === 'global' ? 'global' : String(currentChatId);
    const filePath = `${chatFolder}/${userData.user.id}/${Date.now()}-${randomPart}.${extension}`;

    const storage = db.storage.from('chat-photos');

    const { error: uploadError } = await storage.upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type
    });

    if (uploadError) throw uploadError;

    const messageData = {
      username: myProfile.name,
      content: ONET_IMAGE_PREFIX + filePath,
      chat_id: currentChatId === 'global' ? null : currentChatId,
      sender_id: myProfile.id
    };

    if (replyTo) {
      messageData.reply_text = formatReplyPreview(replyTo);
      cancelReply();
    }

    const { data, error: messageError } = await db
      .from('messages')
      .insert([messageData])
      .select()
      .single();

    if (messageError) throw messageError;
    if (!data) throw new Error('Фото загрузилось, но сообщение не сохранилось.');

    messageCount++;
    updateTitle();
    addMessageToScreen(data);

    if (data.id > lastMessageId) lastMessageId = data.id;
  } catch (error) {
    console.error('Отправка фото:', error);
    alert('Не удалось отправить фото: ' + (error.message || error) +
      '\nПроверь, что выполнен SQL для хранилища chat-photos.');
  } finally {
    if (attachBtn) {
      attachBtn.disabled = false;
      attachBtn.textContent = originalAttachText || '+';
    }

    if (sendBtn) sendBtn.disabled = false;
    if (photoInput) photoInput.value = '';
    if (attachmentMenu) attachmentMenu.classList.remove('show');
  }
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

        if (String(newMsg.sender_id) !== String(myProfile?.id)) {
          onetPlayMessageSound('received');
        }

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
        scheduleChatListRefresh();
      })
      .subscribe(status => console.log('ONet chats realtime:', status));

    realtimeChannels.push(messageChannel, chatChannel);
  } catch (e) {
    console.error('subscribeToNewMessages:', e);
  }
}

function startPolling() {
  setInterval(async () => {
    try {
      if (document.getElementById('screen-chats')?.classList.contains('active')) {
        await loadChatList();
      }

      if (document.getElementById('screen-chat-room')?.classList.contains('active')) {
        const pollingChatId = String(currentChatId);
        const pollingLastId = lastMessageId;
        let query = db.from('messages').select('*')
          .gt('id', pollingLastId)
          .order('created_at', { ascending: true });

        if (pollingChatId === 'global') query = query.is('chat_id', null);
        else query = query.eq('chat_id', pollingChatId);

        const { data } = await query;
        if (pollingChatId !== String(currentChatId)) return;

        if (data && data.length > 0) {
          data.forEach(msg => {
            addMessageToScreen(msg);

            if (msg.id > lastMessageId) lastMessageId = msg.id;
          });
        }
      }
    } catch (e) {
      console.error('polling:', e);
    }
  }, 3000);
}

// ================= СВАЙП ДЛЯ ОТВЕТА =================
let touchStartX = 0;
let touchStartY = 0;
let currentSwipeElement = null;
let swipeMoved = false;
let longPressTimer = null;
let longPressTriggered = false;
let activeMessageForMenu = null;
let pinnedMessageId = null;
const messageReactionCache = new Map();

function clearLongPressTimer() {
  if (longPressTimer) window.clearTimeout(longPressTimer);
  longPressTimer = null;
}

function handleTouchStart(e) {
  const touch = e.touches?.[0] || e.changedTouches?.[0];
  if (!touch) return;
  const message = e.target.closest('.message:not(.system)');
  if (!message) return;
  clearLongPressTimer();
  longPressTriggered = false;
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
  currentSwipeElement = message;
  swipeMoved = false;
  message.classList.remove('reply-returning', 'reply-swipe-left', 'reply-swipe-right');
  message.style.animation = 'none';
  message.style.transition = 'none';
  message.style.transform = 'translate3d(0,0,0)';
  message.style.setProperty('--reply-progress', '0');
  const messageId = message.dataset.msgId;
  longPressTimer = window.setTimeout(() => {
    longPressTriggered = true;
    swipeMoved = false;
    currentSwipeElement = null;
    openMessageActions(message, messageId);
  }, 520);
}

function handleTouchMove(e) {
  if (!currentSwipeElement) return;
  const touch = e.touches?.[0] || e.changedTouches?.[0];
  if (!touch) return;
  const deltaX = touch.clientX - touchStartX;
  const deltaY = touch.clientY - touchStartY;
  if (Math.abs(deltaX) > 9 || Math.abs(deltaY) > 9) clearLongPressTimer();
  if (!swipeMoved && Math.abs(deltaY) > 8 && Math.abs(deltaY) > Math.abs(deltaX)) {
    const element = currentSwipeElement;
    element.classList.remove('reply-swiping', 'reply-swipe-left', 'reply-swipe-right');
    element.style.transition = '';
    element.style.transform = '';
    element.style.animation = '';
    element.style.removeProperty('--reply-progress');
    currentSwipeElement = null;
    return;
  }
  if (Math.abs(deltaX) > 6 && Math.abs(deltaX) > Math.abs(deltaY)) {
    swipeMoved = true;
    const movingRight = deltaX > 0;
    currentSwipeElement.classList.add('reply-swiping');
    currentSwipeElement.classList.toggle('reply-swipe-right', movingRight);
    currentSwipeElement.classList.toggle('reply-swipe-left', !movingRight);
    const distance = Math.sign(deltaX) * Math.min(82, Math.abs(deltaX));
    const progress = Math.min(1, Math.abs(distance) / 58);
    currentSwipeElement.style.transform = 'translate3d(' + distance + 'px,0,0)';
    currentSwipeElement.style.setProperty('--reply-progress', progress.toFixed(2));
  }
}

function finishReplySwipe(element, shouldReply) {
  if (!element) return;
  element.classList.remove('reply-swiping', 'reply-swipe-left', 'reply-swipe-right');
  element.classList.add('reply-returning');
  element.style.animation = 'none';
  element.style.transition = 'transform .34s cubic-bezier(.2,.8,.2,1)';
  element.style.transform = 'translate3d(0,0,0)';
  element.style.setProperty('--reply-progress', '0');
  window.setTimeout(() => {
    element.classList.remove('reply-returning');
    element.style.transition = '';
    element.style.transform = '';
    element.style.animation = '';
    element.style.removeProperty('--reply-progress');
  }, 360);
  if (shouldReply) {
    element.classList.add('reply-triggered');
    window.setTimeout(() => element.classList.remove('reply-triggered'), 520);
  }
}

function handleTouchEnd(e) {
  clearLongPressTimer();
  if (!currentSwipeElement) return;
  const touch = e.changedTouches?.[0];
  const endX = touch ? touch.clientX : touchStartX;
  const deltaX = endX - touchStartX;
  const messageElement = currentSwipeElement;
  const shouldReply = swipeMoved && Math.abs(deltaX) >= 46;
  if (shouldReply) {
    const msg = getMessageDataFromElement(messageElement);
    finishReplySwipe(messageElement, true);
    setReply(msg);
  } else {
    finishReplySwipe(messageElement, false);
  }
  currentSwipeElement = null;
  touchStartX = 0;
  touchStartY = 0;
  swipeMoved = false;
}

function getMessageDataFromElement(element) {
  const sender = element.querySelector('.sender')?.textContent || 'Пользователь';
  const photo = element.querySelector('.message-photo');
  const text = element.querySelector('.message-text');
  return { id: element.dataset.msgId, username: sender, content: photo ? ONET_IMAGE_PREFIX : (text?.textContent || '') };
}

function openMessageActions(element, messageId) {
  closeMessageOverlays();
  const msg = getMessageDataFromElement(element);
  msg.id = messageId;
  activeMessageForMenu = msg;
  const own = element.classList.contains('own');

  // Реакции располагаются над сообщением, действия — под ним.
  openReactionPicker(msg, element);

  const sheet = document.createElement('div');
  sheet.className = 'message-action-sheet';
  const actions = [
    ['📌', 'Закрепить', () => { closeMessageOverlays(); togglePinnedMessage(msg); }],
    ['↩', 'Ответить', () => { closeMessageOverlays(); setReply(msg); }]
  ];
  if (own) actions.push(['🗑', 'Удалить', () => { closeMessageOverlays(); deleteOwnMessage(msg); }]);
  actions.forEach(([icon, label, action]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'message-action-button';
    button.innerHTML = '<span>' + icon + '</span><small>' + label + '</small>';
    button.addEventListener('click', action);
    sheet.appendChild(button);
  });
  const rect = element.getBoundingClientRect();
  const sheetHeight = 62;
  const top = Math.min(window.innerHeight - sheetHeight - 10, rect.bottom + 9);
  sheet.style.top = Math.max(10, top) + 'px';
  sheet.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - (own ? 270 : 205))) + 'px';
  document.body.appendChild(sheet);
  requestAnimationFrame(() => sheet.classList.add('visible'));

  const closeOnOutside = event => {
    if (!sheet.contains(event.target) && !document.querySelector('.message-reaction-picker')?.contains(event.target)) {
      closeMessageOverlays();
      document.removeEventListener('pointerdown', closeOnOutside, true);
    }
  };
  window.setTimeout(() => document.addEventListener('pointerdown', closeOnOutside, true), 0);
}

function closeMessageActions() {
  const sheet = document.querySelector('.message-action-sheet');
  if (sheet && !sheet.classList.contains('closing')) {
    sheet.classList.add('closing');
    window.setTimeout(() => sheet.remove(), 170);
  }
  activeMessageForMenu = null;
}

function closeMessageOverlays() {
  closeMessageActions();
  const picker = document.querySelector('.message-reaction-picker');
  if (picker && !picker.classList.contains('closing')) {
    picker.classList.add('closing');
    window.setTimeout(() => picker.remove(), 170);
  }
}

// Любое прокручивание или уход из чата закрывает меню и выбор реакций.
window.addEventListener('scroll', closeMessageOverlays, true);
window.addEventListener('resize', closeMessageOverlays);
document.addEventListener('visibilitychange', () => { if (document.hidden) closeMessageOverlays(); });
window.addEventListener('pagehide', closeMessageOverlays);


function setReply(msg) {
  replyTo = msg;
  const box = document.getElementById('reply-box');
  const nameEl = document.getElementById('reply-name');
  const textEl = document.getElementById('reply-text');
  if (box) {
    box.style.display = 'flex';
    box.classList.remove('reply-box-enter');
    void box.offsetWidth;
    box.classList.add('reply-box-enter');
  }
  if (nameEl) nameEl.innerText = msg.username;
  if (textEl) {
    const transcript = getCachedVoiceTranscript(msg.content);
    textEl.innerText = isPhotoMessage(msg.content) ? 'Фото' :
      getAudioPath(msg.content) ? (transcript ? 'Голосовое: ' + transcript : 'Голосовое сообщение') :
      getVideoNotePath(msg.content) ? 'Видеокружок' : msg.content;
  }
  if (messageInput) messageInput.focus();
}

window.cancelReply = function() {
  replyTo = null;
  const box = document.getElementById('reply-box');
  if (box) {
    box.classList.remove('reply-box-enter');
    box.style.display = 'none';
  }
};

async function deleteOwnMessage(msg) {
  if (!msg?.id) return;
  const element = document.querySelector('[data-msg-id="' + CSS.escape(String(msg.id)) + '"]');
  if (!element?.classList.contains('own')) return;
  try {
    const { error } = await db.from('messages').delete().eq('id', msg.id);
    if (error) throw error;
    element.classList.add('message-deleting');
    window.setTimeout(() => {
      element.remove();
      messageCount = Math.max(0, messageCount - 1);
      updateTitle();
    }, 300);
  } catch (error) {
    console.error('Удаление сообщения:', error);
    showOnetToast('Не удалось удалить', error.message || 'Проверьте права удаления в Supabase.');
  }
}

function currentChatScope() {
  return currentChatId === 'global' ? 'global' : String(currentChatId);
}

async function togglePinnedMessage(msg) {
  if (!msg?.id) return;
  const scope = currentChatScope();
  try {
    if (String(pinnedMessageId) === String(msg.id)) {
      const { error } = await db.from('onet_chat_pins').delete().eq('scope_key', scope);
      if (error) throw error;
      pinnedMessageId = null;
      renderPinnedMessage(null);
      return;
    }
    const { error } = await db.from('onet_chat_pins').upsert({
      scope_key: scope, message_id: String(msg.id), username: msg.username,
      content_preview: isPhotoMessage(msg.content) ? 'Фото' : String(msg.content || '').slice(0, 180),
      pinned_by: myProfile.id
    }, { onConflict: 'scope_key' });
    if (error) throw error;
    pinnedMessageId = String(msg.id);
    renderPinnedMessage(msg);
  } catch (error) {
    console.error('Закрепление сообщения:', error);
    showOnetToast('Не удалось закрепить', error.message || 'Проверьте права доступа в Supabase.');
  }
}

function renderPinnedMessage(msg) {
  let bar = document.getElementById('pinned-message-bar');
  if (!msg) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('button');
    bar.type = 'button';
    bar.id = 'pinned-message-bar';
    bar.className = 'pinned-message-bar';
    const header = document.querySelector('.chat-header');
    header?.insertAdjacentElement('afterend', bar);
  }
  bar.innerHTML = '<span class="pinned-mark">📌</span><span class="pinned-copy"><strong>Закреплённое сообщение</strong><small></small></span><span class="pinned-arrow">⌄</span>';
  bar.querySelector('small').textContent = (msg.username || 'Пользователь') + ': ' + (isPhotoMessage(msg.content) ? 'Фото' : String(msg.content || '')).slice(0, 100);
  bar.onclick = () => {
    const target = document.querySelector('[data-msg-id="' + CSS.escape(String(msg.id)) + '"]');
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.classList.add('pinned-message-highlight');
    window.setTimeout(() => target?.classList.remove('pinned-message-highlight'), 1300);
  };
}

async function loadPinnedMessage() {
  const { data, error } = await db.from('onet_chat_pins').select('*').eq('scope_key', currentChatScope()).maybeSingle();
  if (error) {
    console.warn('Закреплённое сообщение:', error.message);
    renderPinnedMessage(null);
    return;
  }
  pinnedMessageId = data?.message_id ? String(data.message_id) : null;
  if (!data) { renderPinnedMessage(null); return; }
  renderPinnedMessage({ id: data.message_id, username: data.username, content: data.content_preview });
}

const REACTION_CHOICES = ['❤️','👍','😂','🔥','😍','👏','😮','😢'];
async function openReactionPicker(msg, messageElement = null) {
  const existing = document.querySelector('.message-reaction-picker');
  existing?.remove();
  const picker = document.createElement('div');
  picker.className = 'message-reaction-picker entering';
  REACTION_CHOICES.forEach(emoji => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = emoji;
    button.addEventListener('click', async () => {
      picker.remove();
      try {
        const { data: user } = await db.auth.getUser();
        const authUserId = user?.user?.id;
        if (!authUserId) throw new Error('Войди в ONet заново.');
        const { data: profile } = await db.from('profiles').select('short_id').eq('user_id', authUserId).maybeSingle();
        if (!profile?.short_id) throw new Error('Не найден ID профиля.');
        const { data: old } = await db.from('onet_message_reactions').select('emoji').eq('message_id', String(msg.id)).eq('user_short_id', String(profile.short_id)).maybeSingle();
        const result = old?.emoji === emoji
          ? await db.from('onet_message_reactions').delete().eq('message_id', String(msg.id)).eq('user_short_id', String(profile.short_id))
          : await db.from('onet_message_reactions').upsert({ message_id: String(msg.id), user_short_id: String(profile.short_id), emoji }, { onConflict: 'message_id,user_short_id' });
        if (result.error) throw result.error;
        await loadMessageReactions();
      } catch (error) {
        console.error('Реакция:', error);
        showOnetToast('Не удалось поставить реакцию', error.message || 'Проверьте права доступа в Supabase.');
      }
    });
    picker.appendChild(button);
  });
  const message = messageElement || document.querySelector('[data-msg-id="' + CSS.escape(String(msg.id)) + '"]');
  const rect = message?.getBoundingClientRect();
  picker.style.top = Math.max(8, (rect?.top || 120) - 58) + 'px';
  // Сначала добавляем панель, затем измеряем её фактическую ширину:
  // это не даёт реакциям вылезать за правый край на узких экранах iPhone.
  document.body.appendChild(picker);
  const pickerWidth = picker.getBoundingClientRect().width;
  const maxLeft = Math.max(8, window.innerWidth - pickerWidth - 8);
  const anchorLeft = rect ? rect.left + (rect.width - pickerWidth) / 2 : 8;
  picker.style.left = Math.max(8, Math.min(anchorLeft, maxLeft)) + 'px';
  requestAnimationFrame(() => picker.classList.remove('entering'));
  const dismissPicker = event => {
    if (!picker.contains(event.target)) {
      picker.classList.add('closing');
      window.setTimeout(() => picker.remove(), 170);
      document.removeEventListener('pointerdown', dismissPicker, true);
    }
  };
  window.setTimeout(() => document.addEventListener('pointerdown', dismissPicker, true), 0);
}

async function loadMessageReactions() {
  const ids = Array.from(messagesDiv.querySelectorAll('[data-msg-id]')).map(el => String(el.dataset.msgId));
  if (!ids.length) return;
  const { data, error } = await db.from('onet_message_reactions').select('message_id,emoji').in('message_id', ids);
  if (error) { console.warn('Загрузка реакций:', error.message); return; }
  messagesDiv.querySelectorAll('.message-reactions').forEach(el => el.remove());
  const grouped = {};
  (data || []).forEach(item => { grouped[item.message_id] = grouped[item.message_id] || {}; grouped[item.message_id][item.emoji] = (grouped[item.message_id][item.emoji] || 0) + 1; });
  Object.entries(grouped).forEach(([id, emojis]) => {
    const message = messagesDiv.querySelector('[data-msg-id="' + CSS.escape(id) + '"]');
    if (!message) return;
    const row = document.createElement('div');
    row.className = 'message-reactions';
    Object.entries(emojis).forEach(([emoji, count]) => {
      const chip = document.createElement('span');
      chip.textContent = emoji + ' ' + count;
      row.appendChild(chip);
    });
    message.appendChild(row);
  });
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) document.title = 'ONet';
});

// ================= ЗАПУСК =================
window.onload = () => {
  // Register the offline shell before any authentication/network-dependent startup.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js')
      .catch(err => console.log('SW reg failed:', err));
  }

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

  if (sendBtn) sendBtn.addEventListener('click', sendMessage);
  document.getElementById('voice-record-btn')?.addEventListener('click', onetVoiceToggleRecording);
  document.getElementById('video-note-btn')?.addEventListener('click', onetVideoNoteToggle);
  onetComposerRefresh();
  messageInput?.addEventListener('input', onetComposerRefresh);
  messageInput?.addEventListener('input', handleTypingInput);

  if (attachBtn && attachmentMenu) {
    attachBtn.addEventListener('click', event => {
      event.stopPropagation();
      attachmentMenu.classList.toggle('show');
    });
  }
  if (attachPhotoBtn && photoInput) {
    attachPhotoBtn.addEventListener('click', () => { attachmentMenu?.classList.remove('show'); photoInput.click(); });
  }

  const soloGamesModal = document.getElementById('solo-games-modal');
  const closeSoloGames = () => { soloGamesModal?.classList.remove('show'); soloGamesModal?.setAttribute('aria-hidden','true'); };
  const openSoloGames = () => { attachmentMenu?.classList.remove('show'); soloGamesModal?.classList.add('show'); soloGamesModal?.setAttribute('aria-hidden','false'); };
  document.getElementById('attach-solo-games-btn')?.addEventListener('click', openSoloGames);
  document.getElementById('solo-games-close')?.addEventListener('click', closeSoloGames);
  soloGamesModal?.addEventListener('click', event => { if(event.target===soloGamesModal) closeSoloGames(); });
  document.querySelectorAll('[data-testing-game]').forEach(button => button.addEventListener('click', () => {
    const game = button.dataset.testingGame;
    document.getElementById('screen-testing')?.classList.remove('active');
    document.getElementById('screen-profile')?.classList.add('active');
    if (game === 'odintsovo-chase') openOdintsovoChase();
    else if (game === 'clicker-yellow') openYellowClicker(null);
    else if (game === 'crusher-city') openCrusherGame();
    if (game === 'beat-custom') chooseBeatSong();
    else if (game === 'beat-camera') openBeatGame('solo-camera-' + Date.now(), {soloMode:true,cameraMode:true,notes:beatChart(Date.now()),audioUrl:BEAT_AUDIO_URL,title:'МУЗЫКАЛЬНЫЕ ПЯТКИ · КАМЕРА'});
  }));

  document.getElementById('yellow-clicker-hit')?.addEventListener('click', registerYellowClick);
  document.getElementById('yellow-clicker-start')?.addEventListener('click', startYellowClicker);
  document.getElementById('yellow-clicker-again')?.addEventListener('click', resetYellowClicker);

  soloGamesModal?.querySelectorAll('[data-solo-game]').forEach(button => button.addEventListener('click', () => {
    const game = button.dataset.soloGame;
    closeSoloGames();
    if(game==='golf') startGolfChallenge();
    else if(game==='race') startRaceChallenge();
    else if(game==='beat') startBeatChallenge();
    else if(game==='clicker-yellow') startYellowChallenge();
    else if(game==='odintsovo-chase') startOdintsovoChallenge();
    else if(game==='beat-custom') chooseBeatSong();
    else if(game==='beat-camera') openBeatGame('solo-camera-'+Date.now(),{soloMode:true,cameraMode:true,notes:beatChart(Date.now()),audioUrl:BEAT_AUDIO_URL,title:'МУЗЫКАЛЬНЫЕ ПЯТКИ · КАМЕРА'});
  }));

  const exchangePhotoBtn = document.getElementById('attach-photo-exchange-btn');
  if (exchangePhotoBtn) {
    exchangePhotoBtn.addEventListener('click', () => { attachmentMenu?.classList.remove('show'); startPhotoExchange(); });
  }

  if (photoExchangeInput) {
    photoExchangeInput.addEventListener('change', () => {
      const file = photoExchangeInput.files?.[0];
      const exchangeId = photoExchangeInput.dataset.exchangeId;
      if (file && exchangeId) uploadPhotoExchangePhoto(exchangeId, file);
    });
  }

  const photoViewer = document.getElementById('photo-viewer');
  const photoViewerClose = document.getElementById('photo-viewer-close');
  if (photoViewerClose) photoViewerClose.addEventListener('click', closePhotoViewer);
  if (photoViewer) {
    photoViewer.addEventListener('click', event => {
      if (event.target === photoViewer) closePhotoViewer();
    });
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closePhotoViewer();
  });

  if (photoInput) {
    photoInput.addEventListener('change', () => {
      const file = photoInput.files?.[0];
      if (file) sendPhoto(file);
    });
  }

  document.addEventListener('click', event => {
    if (
      attachmentMenu &&
      !event.target.closest('#attachment-menu') &&
      !event.target.closest('#attach-btn')
    ) {
      attachmentMenu.classList.remove('show');
    }
  });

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

/* ===== ONet: исправления статуса, уведомлений, снега и палитры ===== */

let onetLastSeenBusy = false;

// Последняя активность
async function updateLastSeen() {
  if (!myProfile || onetLastSeenBusy) return;

  onetLastSeenBusy = true;

  try {
    const { data, error } = await db.auth.getUser();
    const user = data?.user;

    if (error || !user?.id) return;

    myProfile.user_id = user.id;

    const { error: updateError } = await db
      .from('profiles')
      .update({ last_seen: new Date().toISOString() })
      .eq('user_id', user.id);

    if (updateError) {
      console.warn('ONet last_seen:', updateError.message);
    }
  } catch (error) {
    console.warn('ONet last_seen:', error);
  } finally {
    onetLastSeenBusy = false;
  }
}

// Статус собеседника
async function updateChatStatus(partnerId) {
  if (!partnerId) return;

  const statusEl = document.getElementById('chat-status');
  if (!statusEl) return;

  statusEl.dataset.partnerId = String(partnerId);

  try {
    const { data, error } = await db
      .from('profiles')
      .select('last_seen')
      .eq('short_id', String(partnerId))
      .maybeSingle();

    if (error) throw error;
    if (statusEl.dataset.partnerId !== String(partnerId) ||
        !document.getElementById('screen-chat-room')?.classList.contains('active')) return;
    if (statusEl.dataset.typing === 'true') return;

    if (!data?.last_seen) {
      statusEl.textContent = 'не в сети';
      return;
    }

    const lastSeen = new Date(data.last_seen);
    const diffMs = Date.now() - lastSeen.getTime();

    if (!Number.isFinite(diffMs)) {
      statusEl.textContent = 'не в сети';
    } else if (diffMs < 60000) {
      statusEl.textContent = 'в сети';
    } else if (diffMs < 3600000) {
      statusEl.textContent =
        `был(а) ${Math.floor(diffMs / 60000)} мин. назад`;
    } else if (diffMs < 86400000) {
      statusEl.textContent =
        `был(а) ${Math.floor(diffMs / 3600000)} ч. назад`;
    } else {
      const options = {
        day: 'numeric',
        month: 'long'
      };

      if (lastSeen.getFullYear() !== new Date().getFullYear()) {
        options.year = 'numeric';
      }

      statusEl.textContent =
        `был(а) ${lastSeen.toLocaleDateString('ru-RU', options)}`;
    }
  } catch (error) {
    console.warn('ONet chat status:', error);
    statusEl.textContent = 'не в сети';
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    updateLastSeen();

    const status = document.getElementById('chat-status');

    if (status?.dataset.partnerId) {
      updateChatStatus(status.dataset.partnerId);
    }
  }
});

window.addEventListener('focus', updateLastSeen);
window.addEventListener('pageshow', updateLastSeen);


// ===== PUSH-УВЕДОМЛЕНИЯ: ПЕРЕКЛЮЧАТЕЛЬ =====
async function updateNotificationCheckbox() {
  const checkbox = document.getElementById('check-notify');
  if (!checkbox) return;

  let enabled = false;
  try {
    if (
      'Notification' in window &&
      Notification.permission === 'granted' &&
      'serviceWorker' in navigator &&
      'PushManager' in window
    ) {
      const registration = await navigator.serviceWorker.getRegistration('/');
      enabled = Boolean(registration && await registration.pushManager.getSubscription());
    }
  } catch (error) {
    console.warn('ONet notification status:', error);
  }

  checkbox.classList.toggle('active', enabled);
  checkbox.setAttribute('aria-checked', enabled ? 'true' : 'false');
}

function showOnetToast(title, message) {
  const toast = document.getElementById('onet-toast');
  if (!toast) return;

  const heading = toast.querySelector('.onet-toast-title');
  const body = toast.querySelector('.onet-toast-message');
  if (heading) heading.textContent = title || 'ONet';
  if (body) body.textContent = message || '';

  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');

  clearTimeout(window.onetToastTimer);
  window.onetToastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

async function getOrCreateOnetPushSubscription(registration, userId) {
  const expectedKey = urlBase64ToUint8Array(ONET_VAPID_PUBLIC_KEY);
  let subscription = await registration.pushManager.getSubscription();

  if (subscription) {
    const currentKey = subscription.options?.applicationServerKey;
    const matches = currentKey &&
      currentKey.byteLength === expectedKey.byteLength &&
      expectedKey.every((byte, index) => byte === new Uint8Array(currentKey)[index]);

    if (!matches) {
      const oldEndpoint = subscription.endpoint;
      await db.from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', oldEndpoint);
      await subscription.unsubscribe();
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expectedKey
    });
  }

  const { error } = await db.from('push_subscriptions').upsert({
    user_id: userId,
    endpoint: subscription.endpoint,
    subscription: subscription.toJSON()
  }, { onConflict: 'user_id,endpoint' });

  if (error) throw error;
  return subscription;
}

window.enableNotifications = async function() {
  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    showOnetToast('Уведомления', 'Этот браузер не поддерживает push-уведомления. Откройте ONet с главного экрана iPhone.');
    return;
  }

  try {
    if (Notification.permission === 'denied') {
      showOnetToast('Уведомления выключены', 'Разрешите уведомления для ONet в настройках iPhone и Safari.');
      return;
    }

    const permission = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

    if (permission !== 'granted') {
      showOnetToast('Уведомления не включены', 'Нужно разрешить уведомления во всплывающем окне iPhone.');
      await updateNotificationCheckbox();
      return;
    }

    const { data: userData, error: userError } = await db.auth.getUser();
    const userId = userData?.user?.id || myProfile?.user_id;
    if (userError || !userId) {
      throw new Error('Не удалось определить ваш аккаунт. Выйдите и войдите в ONet заново.');
    }

    const registration = await navigator.serviceWorker.ready;
    await getOrCreateOnetPushSubscription(registration, userId);
    await updateNotificationCheckbox();

    showOnetToast('Уведомления включены', 'Проверяем доставку уведомлений на это устройство.');
    await sendLoginPushTest();
  } catch (error) {
    console.error('ONet enable notifications failed:', error);
    await updateNotificationCheckbox();
    showOnetToast('Не удалось включить', error?.message || 'Проверьте подключение и попробуйте ещё раз.');
  }
};


let onetLoginPushTestInFlight = false;

// Самопроверка Push: отправляем уведомление на устройства текущего аккаунта
// при открытии ONet или сразу после включения уведомлений.
async function sendLoginPushTest() {
  if (onetLoginPushTestInFlight) return;

  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    console.warn('ONet login push test: Push API недоступен в этом браузере.');
    return;
  }

  if (Notification.permission !== 'granted') {
    console.info('ONet login push test: сначала разрешите уведомления в профиле ONet.');
    return;
  }

  onetLoginPushTestInFlight = true;

  try {
    const { data: userData, error: userError } = await db.auth.getUser();
    const userId = userData?.user?.id;
    if (userError || !userId) throw new Error('Не удалось определить текущий аккаунт.');

    const registration = await navigator.serviceWorker.ready;
    await getOrCreateOnetPushSubscription(registration, userId);

    const { data, error } = await db.functions.invoke('send-push', {
      body: { action: 'self-test' }
    });

    if (error) {
      let details = error?.message || 'Неизвестная ошибка Supabase.';
      try {
        const response = error?.context;
        if (response && typeof response.clone === 'function') {
          const raw = await response.clone().text();
          if (raw) {
            try {
              const parsed = JSON.parse(raw);
              details = parsed.database_error || parsed.error || parsed.message || raw;
              if (parsed.database_code) details += ' (код: ' + parsed.database_code + ')';
              if (parsed.database_details) details += ' — ' + parsed.database_details;
              if (parsed.database_hint) details += ' Подсказка: ' + parsed.database_hint;
            } catch {
              details = raw;
            }
          }
        }
      } catch (readError) {
        console.warn('Could not read send-push error response:', readError);
      }
      throw new Error(details);
    }

    console.info('ONet login push test result:', data);
    if (Number(data?.sent) > 0) {
      showOnetToast('Тест отправлен', 'Сервер передал уведомление устройству. Если оно не появилось, проверим доставку iOS.');
    } else {
      const reason = data?.reason || data?.error || 'Сервер не нашёл активную подписку этого устройства.';
      showOnetToast('Уведомление не отправлено', String(reason));
    }
  } catch (error) {
    console.error('ONet login push test failed:', error);
    showOnetToast('Ошибка теста уведомлений', error?.message || 'Не удалось связаться с сервером отправки.');
  } finally {
    onetLoginPushTestInFlight = false;
  }
}

async function sendPushNotification(message) {
  if (!message?.chat_id || String(message.sender_id) !== String(myProfile?.id)) return;
  try {
    const { data, error } = await db.functions.invoke('send-push', {
      body: { message_id: message.id }
    });
    if (error) console.warn('ONet Push Function:', error);
    else console.log('ONet Push result:', data);
  } catch (error) {
    console.warn('ONet Push request:', error);
  }
}

// ===== НЕПРЕРЫВНЫЙ СНЕГ БЕЗ ВОЛН =====

let onetSnowGeneration = 0;
let onetSnowSpawnTimer = null;

window.stopSnow = function() {
  onetSnowGeneration++;
  clearTimeout(onetSnowSpawnTimer);
  onetSnowSpawnTimer = null;
  document.querySelectorAll('.snowflake').forEach(flake => flake.remove());
};

window.startSnow = function(count = 34) {
  window.stopSnow();
  const generation = onetSnowGeneration;
  const total = Math.max(24, Math.min(42, Number(count) || 34));

  function spawnFlake(initialPhase = null) {
    if (
      generation !== onetSnowGeneration ||
      localStorage.getItem('airnet_theme') !== 'winter'
    ) return;

    const flake = document.createElement('span');
    flake.className = 'snowflake';
    flake.textContent = '❄';
    flake.style.left = (Math.random() * 100).toFixed(2) + '%';
    flake.style.fontSize = (9 + Math.random() * 9).toFixed(1) + 'px';
    flake.style.setProperty('--flake-opacity', (0.38 + Math.random() * 0.42).toFixed(2));
    flake.style.setProperty('--drift', (Math.random() * 56 - 28).toFixed(1) + 'px');

    const duration = 17 + Math.random() * 11;
    flake.style.animationDuration = duration.toFixed(2) + 's';
    if (initialPhase !== null) {
      flake.style.animationDelay = (-initialPhase * duration).toFixed(2) + 's';
    }

    flake.addEventListener('animationend', () => {
      flake.remove();
      if (
        generation === onetSnowGeneration &&
        localStorage.getItem('airnet_theme') === 'winter'
      ) {
        spawnFlake();
      }
    }, { once: true });
    document.body.appendChild(flake);
  }

  // Сразу создаём весь объём снега и равномерно распределяем его по высоте.
  // После этого каждая ушедшая снежинка заменяется одной новой.
  for (let i = 0; i < total; i++) {
    spawnFlake((i + Math.random() * 0.7) / total);
  }
};

// ===== ПАЛИТРА ПО СКРИНШОТУ IPHONE =====

const ONET_PALETTE_HUES = [
  190, 220, 250, 280, 330, 5,
  20, 38, 52, 65, 75, 95
];

function onetHslToHex(h, s, l) {
  s /= 100;
  l /= 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;

  let rgb;

  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];

  return '#' + rgb.map(value =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')
  ).join('');
}

function onetHexToRgb(hex) {
  const value = hex.replace('#', '');

  return [0, 2, 4].map(i =>
    parseInt(value.slice(i, i + 2), 16)
  );
}

function onetRgbToHex(r, g, b) {
  return '#' + [r, g, b].map(value =>
    Math.max(0, Math.min(255, Number(value) || 0))
      .toString(16)
      .padStart(2, '0')
  ).join('');
}

function onetPaletteSelect(color) {
  pendingCustomColor = color;

  const preview =
    document.getElementById('personal-color-preview');

  const current =
    document.getElementById('palette-current-color');

  const done =
    document.querySelector('.personal-theme-done');

  const colorInput =
    document.getElementById('palette-spectrum-input');

  if (preview) preview.style.backgroundColor = color;
  if (current) current.style.backgroundColor = color;
  if (done) done.style.backgroundColor = color;
  if (colorInput) colorInput.value = color;

  const [r, g, b] = onetHexToRgb(color);

  ['r', 'g', 'b'].forEach((channel, index) => {
    const input = document.getElementById(`palette-${channel}`);

    if (input) input.value = [r, g, b][index];
  });

  document.querySelectorAll('.ios-palette-cell').forEach(cell => {
    cell.classList.toggle(
      'selected',
      cell.dataset.color.toLowerCase() === color.toLowerCase()
    );
  });
}

function onetPaletteSetMode(mode) {
  document.querySelectorAll('[data-palette-mode]').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.paletteMode === mode
    );
  });

  const grid = document.getElementById('palette-grid');
  const spectrum =
    document.getElementById('palette-spectrum-panel');

  const sliders =
    document.getElementById('palette-slider-panel');

  if (grid) grid.hidden = mode !== 'grid';
  if (spectrum) spectrum.hidden = mode !== 'spectrum';
  if (sliders) sliders.hidden = mode !== 'sliders';
}

function onetPaletteFavorites() {
  try {
    const saved = JSON.parse(
      localStorage.getItem('onet_palette_favorites') || 'null'
    );

    if (Array.isArray(saved)) return saved;
  } catch (_) {}

  return [
    '#000000',
    '#2860F5',
    '#61C65F',
    '#FFD13F',
    '#EF4C3D'
  ];
}

function onetRenderFavorites() {
  const holder = document.getElementById('palette-favorites');
  if (!holder) return;

  holder.innerHTML = '';

  onetPaletteFavorites().forEach(color => {
    const button = document.createElement('button');

    button.type = 'button';
    button.className = 'ios-palette-favorite';
    button.style.backgroundColor = color;
    button.setAttribute('aria-label', `Выбрать ${color}`);

    button.onclick = () => onetPaletteSelect(color);

    holder.appendChild(button);
  });
}

window.openColorPicker = function() {
  const personalModal =
    document.getElementById('personal-theme-modal');

  const picker =
    document.getElementById('color-picker-modal');

  const grid =
    document.getElementById('palette-grid');

  if (!picker || !grid) return;

  grid.innerHTML = '';

  // Первая строка — оттенки серого, остальные — цветовая сетка.
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 12; col++) {
      let color;

      if (row === 0) {
        const value = Math.round(255 * (1 - col / 11));
        color = onetRgbToHex(value, value, value);
      } else {
        const lightness = 19 + (row - 1) * 8.35;
        const saturation = Math.max(58, 84 - (row - 1) * 3.2);

        color = onetHslToHex(
          ONET_PALETTE_HUES[col],
          saturation,
          lightness
        );
      }

      const cell = document.createElement('button');

      cell.type = 'button';
      cell.className = 'ios-palette-cell';
      cell.style.backgroundColor = color;
      cell.dataset.color = color;
      cell.setAttribute('aria-label', `Выбрать цвет ${color}`);

      cell.onclick = () => onetPaletteSelect(color);

      grid.appendChild(cell);
    }
  }

  document.querySelectorAll('[data-palette-mode]').forEach(button => {
    button.onclick = () =>
      onetPaletteSetMode(button.dataset.paletteMode);
  });

  const spectrumInput =
    document.getElementById('palette-spectrum-input');

  if (spectrumInput) {
    spectrumInput.oninput = () =>
      onetPaletteSelect(spectrumInput.value);
  }

  ['r', 'g', 'b'].forEach(channel => {
    const input = document.getElementById(`palette-${channel}`);

    if (input) {
      input.oninput = () => {
        const values = ['r', 'g', 'b'].map(key =>
          document.getElementById(`palette-${key}`).value
        );

        onetPaletteSelect(onetRgbToHex(...values));
      };
    }
  });

  const addFavorite =
    document.getElementById('palette-add-favorite');

  if (addFavorite) {
    addFavorite.onclick = () => {
      const favorites = onetPaletteFavorites();

      const next = [
        ...favorites.filter(color =>
          color.toLowerCase() !== pendingCustomColor.toLowerCase()
        ),
        pendingCustomColor
      ].slice(-6);

      localStorage.setItem(
        'onet_palette_favorites',
        JSON.stringify(next)
      );

      onetRenderFavorites();
    };
  }

  const eyedropper =
    document.getElementById('palette-eyedropper');

  if (eyedropper) {
    eyedropper.onclick = async () => {
      if ('EyeDropper' in window) {
        try {
          const result = await new EyeDropper().open();
          onetPaletteSelect(result.sRGBHex);
        } catch (_) {}
      } else if (spectrumInput) {
        spectrumInput.click();
      }
    };
  }

  const closeButton = document.getElementById('palette-close');

  if (closeButton) {
    closeButton.onclick = window.closeColorPicker;
  }

  onetRenderFavorites();

  onetPaletteSelect(
    pendingCustomColor ||
    localStorage.getItem('airnet_custom_color') ||
    '#B1DD8D'
  );

  onetPaletteSetMode('grid');

  if (personalModal) personalModal.classList.remove('show');

  picker.classList.add('show');
};

window.closeColorPicker = function() {
  const picker = document.getElementById('color-picker-modal');
  const personalModal =
    document.getElementById('personal-theme-modal');

  if (picker) picker.classList.remove('show');
  if (personalModal) personalModal.classList.add('show');
};

window.closePersonalTheme = function() {
  const modal = document.getElementById('personal-theme-modal');

  if (modal) modal.classList.remove('show');

  localStorage.setItem('airnet_custom_color', pendingCustomColor);

  applyTheme('personal', pendingCustomColor);
};


// Если отправляется фотография, уведомляем получателя так же,
// как и при отправке обычного текстового сообщения.
async function sendPhoto(file) {
  if (!file || !myProfile) return;

  if (!file.type?.startsWith('image/')) {
    alert('Выбери файл изображения.');
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    alert('Фото должно быть не больше 10 МБ.');
    return;
  }

  const originalAttachText = attachBtn?.textContent;

  if (attachBtn) {
    attachBtn.disabled = true;
    attachBtn.textContent = '…';
  }

  if (sendBtn) sendBtn.disabled = true;

  let uploadedPath = null;

  try {
    const { data: userData, error: userError } =
      await db.auth.getUser();

    if (userError || !userData?.user?.id) {
      throw new Error('Нужно заново войти в аккаунт.');
    }

    const extension = (file.name.split('.').pop() || 'jpg')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 8) || 'jpg';

    const randomPart = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : Math.random().toString(36).slice(2);

    const chatFolder =
      currentChatId === 'global' ? 'global' : String(currentChatId);

    uploadedPath =
      `${chatFolder}/${userData.user.id}/${Date.now()}-${randomPart}.${extension}`;

    const storage = db.storage.from('chat-photos');

    const { error: uploadError } = await storage.upload(
      uploadedPath,
      file,
      {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type
      }
    );

    if (uploadError) throw uploadError;

    const messageData = {
      username: myProfile.name,
      content: ONET_IMAGE_PREFIX + uploadedPath,
      chat_id: currentChatId === 'global' ? null : currentChatId,
      sender_id: myProfile.id
    };

    if (replyTo) {
      messageData.reply_text = formatReplyPreview(replyTo);

      cancelReply();
    }

    const { data, error: messageError } = await db
      .from('messages')
      .insert([messageData])
      .select()
      .single();

    if (messageError) throw messageError;
    if (!data) throw new Error('Фото загрузилось, но сообщение не сохранилось.');

    messageCount++;
    updateTitle();
    addMessageToScreen(data);

    if (data.id > lastMessageId) lastMessageId = data.id;

    sendPushNotification(data);

  } catch (error) {
    console.error('Отправка фото:', error);

    if (uploadedPath) {
      await db.storage.from('chat-photos')
        .remove([uploadedPath])
        .catch(() => {});
    }

    alert('Не удалось отправить фото: ' + (error.message || error));

  } finally {
    if (attachBtn) {
      attachBtn.disabled = false;
      attachBtn.textContent = originalAttachText || '+';
    }

    if (sendBtn) sendBtn.disabled = false;
    if (photoInput) photoInput.value = '';
    if (attachmentMenu) attachmentMenu.classList.remove('show');
  }
}

// Убираем линию под темой «Тёмное».
document.getElementById('check-dark')
  ?.closest('.theme-item')
  ?.classList.add('no-bottom-line');

// Обновляем снег сразу, если зимняя тема уже выбрана.
if (localStorage.getItem('airnet_theme') === 'winter') {
  window.startSnow(34);
}


/* ===== ONet GROUP LIVE: camera preview, rooms and LiveKit ===== */
let onetLiveRoom = null;
let onetLiveRoomInfo = null;
let onetLivePreviewStream = null;
let onetLiveIsHost = false;
let onetLiveMicEnabled = true;
let onetLiveCameraEnabled = true;
let onetLiveListTimer = null;

function onetLiveScreen(id) {
  document.querySelectorAll('#app > .screen').forEach(screen => screen.classList.remove('active'));
  const target = document.getElementById(id);
  if (target) target.classList.add('active');
  const nav = document.getElementById('bottom-nav');
  if (nav) nav.style.display = 'none';
}

async function onetLiveStartPreview() {
  const video = document.getElementById('live-camera-preview');
  const placeholder = document.getElementById('live-camera-placeholder');
  if (!video || !navigator.mediaDevices?.getUserMedia) {
    if (placeholder) placeholder.querySelector('span').textContent = 'Камера недоступна в этом браузере.';
    return;
  }
  onetLiveStopPreview();
  try {
    onetLivePreviewStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = onetLivePreviewStream;
    await video.play().catch(() => {});
    if (placeholder) placeholder.style.display = 'none';
  } catch (error) {
    console.warn('ONet live camera preview:', error);
    if (placeholder) {
      placeholder.style.display = 'flex';
      const span = placeholder.querySelector('span');
      if (span) span.textContent = error.name === 'NotAllowedError'
        ? 'Разреши ONet доступ к камере в настройках браузера.'
        : 'Не удалось включить камеру. Проверь разрешения и попробуй ещё раз.';
    }
  }
}

function onetLiveStopPreview() {
  if (onetLivePreviewStream) {
    onetLivePreviewStream.getTracks().forEach(track => track.stop());
    onetLivePreviewStream = null;
  }
  const video = document.getElementById('live-camera-preview');
  if (video) video.srcObject = null;
}

window.openOnetLiveHub = async function() {
  onetLiveScreen('screen-live-hub');
  const panel = document.getElementById('live-list-panel');
  if (panel) panel.hidden = true;
  await onetLiveStartPreview();
};

function onetLiveShowHub() {
  if (onetLiveListTimer) clearInterval(onetLiveListTimer);
  onetLiveListTimer = null;
  onetLiveScreen('screen-live-hub');
  onetLiveStartPreview();
}

function onetLiveShowList() {
  const panel = document.getElementById('live-list-panel');
  if (panel) panel.hidden = false;
  onetLiveLoadRooms();
  if (onetLiveListTimer) clearInterval(onetLiveListTimer);
  onetLiveListTimer = setInterval(onetLiveLoadRooms, 7000);
}

async function onetLiveLoadRooms() {
  const holder = document.getElementById('live-rooms-list');
  if (!holder) return;
  try {
    const { data, error } = await db.functions.invoke('livekit-token', {
      body: { action: 'list' }
    });
    if (error) throw error;
    const rooms = data?.rooms || [];
    if (!rooms.length) {
      holder.innerHTML = '<div class="live-empty-state">Сейчас нет активных эфиров.<br>Можешь начать свой!</div>';
      return;
    }
    holder.innerHTML = '';
    rooms.forEach(room => {
      const card = document.createElement('div');
      card.className = 'live-room-card';
      const avatar = document.createElement('div');
      avatar.className = 'live-room-avatar';
      avatar.textContent = (room.host_name || 'Э').slice(0, 1).toUpperCase();
      const copy = document.createElement('div');
      copy.className = 'live-room-copy';
      const title = document.createElement('strong');
      title.textContent = room.title || 'Прямой эфир';
      const meta = document.createElement('span');
      meta.textContent = 'Ведущий: ' + (room.host_name || 'Пользователь') + ' · ID ' + room.host_short_id;
      copy.append(title, meta);
      const join = document.createElement('button');
      join.type = 'button';
      join.className = 'live-join-btn';
      join.textContent = 'Войти';
      join.addEventListener('click', () => onetLiveJoinRoom(room.id, false));
      card.append(avatar, copy, join);
      holder.appendChild(card);
    });
  } catch (error) {
    console.error('ONet live room list:', error);
    holder.innerHTML = '<div class="live-empty-state">Не удалось загрузить эфиры.<br>' +
      (error.message || 'Проверь подключение и настройку сервера.') + '</div>';
  }
}

async function onetLiveGetRoomAccess(action, roomId) {
  const body = { action: action };
  if (roomId) body.room_id = roomId;
  const { data, error } = await db.functions.invoke('livekit-token', { body });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  if (!data?.token || !data?.server_url) throw new Error('Сервер не выдал доступ к эфиру.');
  return data;
}

async function onetLiveStartRoom() {
  const button = document.getElementById('live-start-btn');
  if (button) { button.disabled = true; button.textContent = 'Создаём эфир…'; }
  try {
    const access = await onetLiveGetRoomAccess('create');
    onetLiveIsHost = true;
    await onetLiveConnect(access);
  } catch (error) {
    console.error('ONet live create:', error);
    if (onetLiveRoom || onetLiveRoomInfo) await onetLiveLeaveRoom();
    showOnetToast('Не удалось начать эфир', error.message || 'Попробуй ещё раз.');
  } finally {
    if (button) { button.disabled = false; button.textContent = 'Начать эфир'; }
  }
}

async function onetLiveJoinRoom(roomId) {
  try {
    const access = await onetLiveGetRoomAccess('join', roomId);
    onetLiveIsHost = false;
    if (onetLiveListTimer) clearInterval(onetLiveListTimer);
    onetLiveListTimer = null;
    await onetLiveConnect(access);
  } catch (error) {
    console.error('ONet live join:', error);
    if (onetLiveRoom) await onetLiveLeaveRoom();
    showOnetToast('Не удалось войти', error.message || 'Эфир уже завершён.');
    onetLiveLoadRooms();
  }
}

function onetLiveParticipantTile(participant) {
  const grid = document.getElementById('live-video-grid');
  if (!grid) return null;
  const id = 'live-participant-' + String(participant.identity).replace(/[^a-zA-Z0-9_-]/g, '_');
  let tile = document.getElementById(id);
  if (!tile) {
    tile = document.createElement('div');
    tile.id = id;
    tile.className = 'live-participant-tile';
    const label = document.createElement('span');
    label.className = 'live-participant-name';
    label.textContent = participant.name || 'Участник';
    tile.appendChild(label);
    grid.appendChild(tile);
  }
  return tile;
}

function onetLiveAttachTrack(track, participant, isLocal) {
  if (!track) return;
  if (track.kind === 'audio') {
    if (isLocal) return;
    const audio = track.attach();
    audio.className = 'live-audio-element';
    audio.autoplay = true;
    document.body.appendChild(audio);
    return;
  }
  if (track.kind !== 'video') return;
  const tile = onetLiveParticipantTile(participant);
  if (!tile) return;
  const existing = tile.querySelector('video');
  if (existing) existing.remove();
  const video = track.attach();
  video.autoplay = true;
  video.playsInline = true;
  video.muted = !!isLocal;
  tile.insertBefore(video, tile.firstChild);
}

function onetLiveUpdateGrid() {
  const grid = document.getElementById('live-video-grid');
  if (!grid) return;
  const count = grid.querySelectorAll('.live-participant-tile').length;
  grid.dataset.count = String(Math.max(1, count));
  const countLabel = document.getElementById('live-participant-count');
  if (countLabel) countLabel.textContent = count + (count === 1 ? ' участник' : ' участников');
}

function onetLiveRemoveParticipant(participant) {
  const id = 'live-participant-' + String(participant.identity).replace(/[^a-zA-Z0-9_-]/g, '_');
  document.getElementById(id)?.remove();
  onetLiveUpdateGrid();
}

async function onetLiveConnect(access) {
  if (!window.LivekitClient?.Room) throw new Error('Не загрузился модуль видеосвязи. Обнови страницу и попробуй ещё раз.');
  onetLiveStopPreview();
  onetLiveRoomInfo = access.room;
  const title = document.getElementById('live-call-title');
  if (title) title.textContent = access.room?.title || 'Прямой эфир';
  const grid = document.getElementById('live-video-grid');
  if (grid) grid.innerHTML = '';
  onetLiveScreen('screen-live-room');

  const Room = window.LivekitClient.Room;
  const RoomEvent = window.LivekitClient.RoomEvent;
  onetLiveRoom = new Room({ adaptiveStream: true, dynacast: true });
  const room = onetLiveRoom;

  room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
    onetLiveAttachTrack(track, participant, false);
    onetLiveUpdateGrid();
  });
  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    track.detach().forEach(element => element.remove());
  });
  room.on(RoomEvent.ParticipantConnected, () => onetLiveUpdateGrid());
  room.on(RoomEvent.ParticipantDisconnected, participant => onetLiveRemoveParticipant(participant));
  room.on(RoomEvent.LocalTrackPublished, publication => {
    if (publication.track) onetLiveAttachTrack(publication.track, room.localParticipant, true);
    onetLiveUpdateGrid();
  });
  room.on(RoomEvent.Disconnected, () => {
    document.querySelectorAll('.live-audio-element').forEach(element => element.remove());
  });

  await room.connect(access.server_url, access.token);
  await room.localParticipant.enableCameraAndMicrophone();

  for (const publication of room.localParticipant.trackPublications.values()) {
    if (publication.track) onetLiveAttachTrack(publication.track, room.localParticipant, true);
  }
  for (const participant of room.remoteParticipants.values()) {
    for (const publication of participant.trackPublications.values()) {
      if (publication.track) onetLiveAttachTrack(publication.track, participant, false);
    }
  }
  onetLiveUpdateGrid();
}

async function onetLiveLeaveRoom() {
  const room = onetLiveRoom;
  onetLiveRoom = null;
  if (room) {
    try { await room.disconnect(); } catch (_) {}
  }
  document.querySelectorAll('.live-audio-element').forEach(element => element.remove());
  if (onetLiveIsHost && onetLiveRoomInfo?.id) {
    try {
      await db.functions.invoke('livekit-token', {
        body: { action: 'end', room_id: onetLiveRoomInfo.id }
      });
    } catch (error) {
      console.warn('ONet live end:', error);
    }
  }
  onetLiveRoomInfo = null;
  onetLiveIsHost = false;
  onetLiveMicEnabled = true;
  onetLiveCameraEnabled = true;
  const mic = document.getElementById('live-mic-btn');
  const camera = document.getElementById('live-camera-btn');
  if (mic) mic.classList.remove('is-off');
  if (camera) camera.classList.remove('is-off');
  onetLiveShowHub();
}

function onetLiveBindControls() {
  document.getElementById('open-live-btn')?.addEventListener('click', window.openOnetLiveHub);
  document.getElementById('live-hub-back')?.addEventListener('click', () => {
    onetLiveStopPreview();
    onetLiveScreen('screen-chats');
    const nav = document.getElementById('bottom-nav');
    if (nav) nav.style.display = 'flex';
  });
  document.getElementById('live-show-rooms-btn')?.addEventListener('click', onetLiveShowList);
  document.getElementById('live-list-back')?.addEventListener('click', () => {
    const panel = document.getElementById('live-list-panel');
    if (panel) panel.hidden = true;
    if (onetLiveListTimer) clearInterval(onetLiveListTimer);
    onetLiveListTimer = null;
  });
  document.getElementById('live-refresh-btn')?.addEventListener('click', onetLiveLoadRooms);
  document.getElementById('live-start-btn')?.addEventListener('click', onetLiveStartRoom);
  document.getElementById('live-call-back')?.addEventListener('click', onetLiveLeaveRoom);
  document.getElementById('live-leave-btn')?.addEventListener('click', onetLiveLeaveRoom);
  document.getElementById('live-mic-btn')?.addEventListener('click', async () => {
    if (!onetLiveRoom) return;
    onetLiveMicEnabled = !onetLiveMicEnabled;
    await onetLiveRoom.localParticipant.setMicrophoneEnabled(onetLiveMicEnabled);
    const button = document.getElementById('live-mic-btn');
    button.classList.toggle('is-off', !onetLiveMicEnabled);
    button.querySelector('small').textContent = onetLiveMicEnabled ? 'Микрофон' : 'Без звука';
  });
  document.getElementById('live-camera-btn')?.addEventListener('click', async () => {
    if (!onetLiveRoom) return;
    onetLiveCameraEnabled = !onetLiveCameraEnabled;
    await onetLiveRoom.localParticipant.setCameraEnabled(onetLiveCameraEnabled);
    const button = document.getElementById('live-camera-btn');
    button.classList.toggle('is-off', !onetLiveCameraEnabled);
    button.querySelector('small').textContent = onetLiveCameraEnabled ? 'Камера' : 'Камера выкл.';
  });
}

document.addEventListener('DOMContentLoaded', onetLiveBindControls);



async function saveMyProfilePreferences() {
  try {
    const { data: authData } = await db.auth.getUser();
    const userId = authData?.user?.id || myProfile?.user_id;
    if (!userId) return;
    const { error } = await db.from('profile_preferences').upsert({
      user_id: userId,
      theme: localStorage.getItem('airnet_theme') || 'personal',
      wallpaper: localStorage.getItem('onet_chat_wallpaper') || 'none',
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });
    if (error) console.warn('Сохранение оформления профиля:', error.message);
  } catch (error) {
    console.warn('Сохранение оформления профиля:', error);
  }
}

// ================= ПРОФИЛЬ СОБЕСЕДНИКА =================
function setPartnerAvatar(element, url, frame = 'orbit') {
  if (!element) return;
  element.style.backgroundImage = url ? 'url("' + String(url).replace(/"/g, '%22') + '")' : '';
  element.classList.toggle('has-photo', Boolean(url));
  if (url) element.textContent = '';
  else element.innerHTML = avatarPlaceholderSvg('person');
  applyAvatarFrame(element, frame);
}

async function updateChatHeaderAvatar(shortId) {
  const button = document.getElementById('chat-partner-profile-btn');
  const avatar = document.getElementById('chat-header-avatar');
  if (!button || !avatar || !shortId) return;
  try {
    const { data } = await db.from('profiles').select('avatar_url').eq('short_id', shortId).maybeSingle();
    if (String(currentPartnerId) !== String(shortId)) return;
    setPartnerAvatar(avatar, data?.avatar_url || '');
  } catch (error) {
    console.warn('Аватар собеседника:', error);
    setPartnerAvatar(avatar, '');
  }
}

function formatPartnerDate(value) {
  if (!value) return 'Не указана';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Не указана';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatPartnerPresence(value) {
  if (!value) return { text: 'Время последнего посещения неизвестно', online: false };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { text: 'Время последнего посещения неизвестно', online: false };
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 2) return { text: 'В сети', online: true };
  if (minutes < 60) return { text: 'Был(а) ' + minutes + ' мин. назад', online: false };
  if (minutes < 1440) return { text: 'Был(а) ' + Math.floor(minutes / 60) + ' ч. назад', online: false };
  return { text: 'Был(а) ' + formatPartnerDate(value), online: false };
}

function partnerPreferenceLabel(value, kind) {
  const maps = {
    theme: { dark: 'Тёмная', day: 'Цвет дня', winter: 'Зимняя', personal: 'Персональная' },
    wallpaper: { none: 'Без обоев', stripes: 'Полоски', circles: 'Кружочки', stars: 'Звёздочки' }
  };
  return maps[kind]?.[String(value || '').toLowerCase()] || 'Не указано';
}

window.openPartnerProfile = async function() {
  if (!currentPartnerId || currentChatId === 'global') return;
  const overlay = document.getElementById('partner-profile-overlay');
  if (!overlay) return;
  overlay.classList.add('show');
  overlay.setAttribute('aria-hidden', 'false');
  document.getElementById('partner-profile-name').textContent = currentPartnerName || 'Пользователь';
  document.getElementById('partner-profile-id').textContent = currentPartnerId;
  document.getElementById('partner-profile-rank').textContent = '—';
  document.getElementById('partner-profile-created').textContent = 'Не указана';
  document.getElementById('partner-profile-theme').textContent = 'Не указано';
  document.getElementById('partner-profile-wallpaper').textContent = 'Не указано';
  const presence = document.getElementById('partner-profile-presence');
  presence.textContent = 'Загрузка статуса…';
  presence.classList.remove('is-online');
  setPartnerAvatar(document.getElementById('partner-profile-avatar'), '', 'orbit');

  try {
    const { data, error } = await db.from('profiles').select('*').eq('short_id', currentPartnerId).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Профиль не найден или недоступен.');
    document.getElementById('partner-profile-name').textContent = data.username || currentPartnerName || 'Пользователь';
    document.getElementById('partner-profile-id').textContent = data.short_id || currentPartnerId;
    document.getElementById('partner-profile-rank').textContent = String(Math.floor(Math.max(0, Number(data.messenger_seconds) || 0) / 600));
    document.getElementById('partner-profile-created').textContent = formatPartnerDate(data.created_at || data.registered_at);
    let savedPreferences = null;
    const { data: preferences } = await db.from('profile_preferences').select('theme, wallpaper').eq('user_id', data.user_id).maybeSingle();
    savedPreferences = preferences || null;
    document.getElementById('partner-profile-theme').textContent = partnerPreferenceLabel(savedPreferences?.theme || data.theme || data.app_theme, 'theme');
    document.getElementById('partner-profile-wallpaper').textContent = partnerPreferenceLabel(savedPreferences?.wallpaper || data.chat_wallpaper || data.wallpaper, 'wallpaper');
    setPartnerAvatar(document.getElementById('partner-profile-avatar'), data.avatar_url || '', data.avatar_frame || 'orbit');
    renderMessengerTime(document.getElementById('partner-profile-messenger-time'), Number(data.messenger_seconds) || 0);
    renderGameRecords(document.getElementById('partner-profile-game-records'), data.game_records || {});
    const state = formatPartnerPresence(data.last_seen);
    presence.textContent = state.text;
    presence.classList.toggle('is-online', state.online);
  } catch (error) {
    console.error('Открытие профиля собеседника:', error);
    presence.textContent = 'Не удалось загрузить профиль';
    showOnetToast('Профиль недоступен', error.message || 'Попробуй ещё раз.');
  }
};

window.closePartnerProfile = function() {
  const overlay = document.getElementById('partner-profile-overlay');
  overlay?.classList.remove('show');
  overlay?.setAttribute('aria-hidden', 'true');
};

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('chat-partner-profile-btn')?.addEventListener('click', () => window.openPartnerProfile());
  document.getElementById('partner-profile-overlay')?.addEventListener('click', event => {
    if (event.target.id === 'partner-profile-overlay') window.closePartnerProfile();
  });
});

function parseYellowEvent(content){if(typeof content!=='string'||!content.startsWith(ONET_YELLOW_PREFIX))return null;try{return JSON.parse(content.slice(ONET_YELLOW_PREFIX.length));}catch(e){return null;}}
async function sendYellowEvent(payload){const message={username:myProfile.name,content:ONET_YELLOW_PREFIX+JSON.stringify(payload),chat_id:String(currentChatId),sender_id:String(myProfile.id)};const {error}=await db.from('messages').insert([message]);if(error)throw error;handleYellowMessage(message,payload);}
async function startYellowChallenge(){if(!myProfile)return;if(!currentChatId||currentChatId==='global'||!currentPartnerId){showOnetToast('Кликер по жолтой','Предложить игру можно только в личном чате.');return;}const gameId=window.crypto?.randomUUID?window.crypto.randomUUID():'yellow-'+Date.now()+'-'+Math.random().toString(36).slice(2);try{await sendYellowEvent({type:'offer',gameId,creatorId:String(myProfile.id),creatorName:String(myProfile.name||'Пользователь'),partnerId:String(currentPartnerId),partnerName:String(currentPartnerName||currentPartnerId)});closeSoloGames();}catch(e){console.error('Кликер вызов:',e);showOnetToast('Не удалось отправить вызов',e.message||'Попробуй ещё раз.');}}
function renderYellowChallenge(state){if(!state?.card||!myProfile)return;const me=String(myProfile.id),other=me===state.creatorId?state.partnerId:state.creatorId;for(const [id,slot] of [['own',me],['rival',other]]){const box=state.card.querySelector('[data-yellow-player="'+id+'"]');if(!box)continue;box.replaceChildren();const name=document.createElement('strong');name.textContent=slot===me?'Вы':(slot===state.creatorId?state.creatorName:state.partnerName);const score=document.createElement('span');score.className='golf-player-score';score.textContent=state.results[slot]!=null?state.results[slot]+' очков':'Ожидает игру';box.append(name,score);if(slot===me&&state.results[slot]==null){const btn=document.createElement('button');btn.className='golf-play-button';btn.textContent='Играть';btn.addEventListener('click',()=>openYellowClicker(state.gameId));box.append(btn);}}const winner=state.card.querySelector('.golf-winner');if(state.results[me]!=null&&state.results[other]!=null&&winner){winner.hidden=false;winner.textContent=state.results[me]===state.results[other]?'Ничья!':(state.results[me]>state.results[other]?'Вы победили!':'Победил(а) '+(other===state.creatorId?state.creatorName:state.partnerName))+' · '+state.results[me]+':'+state.results[other];}}
function handleYellowMessage(message,event){if(!event?.gameId)return;let state=yellowChallengeStates.get(String(event.gameId));if(event.type==='offer'){if(String(event.partnerId)!==String(myProfile?.id)&&String(event.creatorId)!==String(myProfile?.id))return;if(!state){state={gameId:String(event.gameId),creatorId:String(event.creatorId||message.sender_id),creatorName:String(event.creatorName||message.username||'Игрок'),partnerId:String(event.partnerId||''),partnerName:String(event.partnerName||'Собеседник'),results:{},card:null};yellowChallengeStates.set(state.gameId,state);}if(!state.card){const intro=document.createElement('div');intro.className='message system golf-intro';intro.textContent=state.creatorId===String(myProfile?.id)?'Вы предложили сыграть в кликер':'Вам предложили сыграть в кликер по жолтой';messagesDiv.appendChild(intro);const card=document.createElement('section');card.className='golf-challenge-card yellow-challenge-card';card.innerHTML='<div class="golf-card-heading"><span class="golf-card-mark">👆</span><div><strong>Кликер по жолтой</strong><small>60 секунд · 1 нажатие = 1 очко</small></div></div><p class="golf-card-note">Каждый играет по одной минуте. Побеждает тот, кто наберёт больше очков.</p><div class="golf-score-columns"><div class="golf-player-box" data-yellow-player="own"></div><div class="golf-player-box" data-yellow-player="rival"></div></div><div class="golf-winner" hidden></div>';messagesDiv.appendChild(card);state.card=card;}renderYellowChallenge(state);}else if(event.type==='result'&&state){const id=String(event.playerId||message.sender_id);if(id===state.creatorId||id===state.partnerId){state.results[id]=Number(event.score)||0;renderYellowChallenge(state);}}}
function parseOdintsovoEvent(content){if(typeof content!=='string'||!content.startsWith(ONET_CHASE_PREFIX))return null;try{return JSON.parse(content.slice(ONET_CHASE_PREFIX.length));}catch(e){return null;}}
async function startOdintsovoChallenge(){
 if(!myProfile)return;
 if(!currentChatId||currentChatId==='global'||!currentPartnerId){showOnetToast('Догонялки в Одинцово','Предложить игру можно только в личном чате.');return;}
 const payload={type:'offer',gameId:window.crypto?.randomUUID?window.crypto.randomUUID():'chase-'+Date.now(),creatorId:String(myProfile.id),creatorName:String(myProfile.name||'Пользователь'),partnerId:String(currentPartnerId),partnerName:String(currentPartnerName||currentPartnerId)};
 try{await sendOdintsovoEvent(payload);attachmentMenu?.classList.remove('show');}
 catch(e){console.error('Предложение догонялок:',e);showOnetToast('Не удалось предложить игру',e.message||'Попробуй ещё раз.');}
}
async function sendOdintsovoEvent(payload){
 const {data,error}=await db.from('messages').insert([{username:myProfile.name,content:ONET_CHASE_PREFIX+JSON.stringify(payload),chat_id:String(currentChatId),sender_id:String(myProfile.id)}]).select().single();
 if(error)throw error;if(data&&String(currentChatId)===String(data.chat_id))addMessageToScreen(data);if(data?.id&&Number(data.id)>Number(lastMessageId))lastMessageId=Number(data.id);
}
function renderOdintsovoChallenge(state){
 if(!state?.card||!myProfile)return;
 const me=String(myProfile.id),other=state.creatorId===me?state.partnerId:state.creatorId,own=state.results[me],rival=state.results[other];
 const fill=(selector,label,result,isMe)=>{const box=state.card.querySelector(selector);if(!box)return;box.replaceChildren();const name=document.createElement('strong');name.textContent=label;const score=document.createElement('span');score.className='golf-player-score';score.textContent=result?result.points.toLocaleString('ru-RU')+' очков':'Ожидает игру';const detail=document.createElement('small');detail.textContent=result?(result.escaped?'Кобилджон сбежал':'Тимофей поймал Кобилджона')+' · '+result.seconds+' сек.':'Пробегите школьный маршрут каждый самостоятельно';box.append(name,score,detail);if(isMe&&!result){const play=document.createElement('button');play.type='button';play.className='golf-play-button';play.textContent='Играть';play.addEventListener('click',()=>openOdintsovoChase(state.gameId));box.appendChild(play);}else if(isMe&&result){const done=document.createElement('span');done.className='golf-done-label';done.textContent='Вы сыграли';box.appendChild(done);}};
 fill('[data-chase-player="own"]','Вы',own,true);fill('[data-chase-player="rival"]',state.creatorId===me?state.partnerName:state.creatorName,rival,false);
 const note=state.card.querySelector('.golf-card-note'),winner=state.card.querySelector('.golf-winner');
 if(own&&rival){winner.textContent=(own.points===rival.points?'Ничья!':own.points>rival.points?'Вы победили!':(state.creatorId===me?state.partnerName:state.creatorName)+' победил(а)!')+' Итог: '+own.points+' : '+rival.points;winner.hidden=false;note.textContent='Оба игрока прошли школьную погоню.';}
 else{winner.hidden=true;note.textContent=own?'Ваш результат сохранён. Ждём результат собеседника.':rival?'Собеседник уже сыграл. Теперь ваша очередь!':'Каждый проходит одну и ту же школьную погоню отдельно. Победит лучший результат.';}
}
function handleOdintsovoMessage(message,event){
 if(!event?.gameId||!messagesDiv)return;const gameId=String(event.gameId);let state=odintsovoChallengeStates.get(gameId);
 if(event.type==='offer'){
  if(!state){state={gameId,creatorId:String(event.creatorId||message.sender_id),creatorName:String(event.creatorName||message.username||'Пользователь'),partnerId:String(event.partnerId||''),partnerName:String(event.partnerName||'Собеседник'),results:{},card:null};odintsovoChallengeStates.set(gameId,state);}
  if(!state.card){const intro=document.createElement('div');intro.className='message system golf-intro';intro.textContent=state.creatorId===String(myProfile?.id)?'Вы предложили школьную погоню':'Вам предложили школьную погоню';messagesDiv.appendChild(intro);const card=document.createElement('section');card.className='golf-challenge-card race-challenge-card';card.dataset.chaseId=gameId;card.innerHTML='<div class="golf-card-heading"><span class="golf-card-mark">💀🩷</span><div><strong>Соревнование</strong><small>Догонялки в Одинцово · 3 этажа</small></div></div><p class="golf-card-note">Каждый проходит школьный маршрут самостоятельно. Побеждает лучший результат!</p><div class="golf-score-columns"><div class="golf-player-box" data-chase-player="own"></div><div class="golf-player-box" data-chase-player="rival"></div></div><div class="golf-winner" hidden></div>';messagesDiv.appendChild(card);state.card=card;}
  renderOdintsovoChallenge(state);
 }else if(event.type==='result'&&state){const id=String(event.playerId||message.sender_id||'');if(id&&event.result&&!state.results[id]){state.results[id]=event.result;renderOdintsovoChallenge(state);}}
}
function parseRaceEvent(content) {
  if (typeof content !== 'string' || !content.startsWith(ONET_RACE_PREFIX)) return null;
  try { const payload=JSON.parse(content.slice(ONET_RACE_PREFIX.length)); return payload&&typeof payload==='object'?payload:null; }
  catch(error){console.warn('Некорректное событие гонки:',error);return null;}
}
async function sendRaceEvent(payload) {
  const {data,error}=await db.from('messages').insert([{username:myProfile.name,content:ONET_RACE_PREFIX+JSON.stringify(payload),chat_id:String(currentChatId),sender_id:String(myProfile.id)}]).select().single();
  if(error)throw error;
  if(data&&String(currentChatId)===String(data.chat_id))addMessageToScreen(data);
  if(data?.id&&Number(data.id)>Number(lastMessageId))lastMessageId=Number(data.id);
}
async function startRaceChallenge(){
  if(!myProfile)return;
  if(!currentChatId||currentChatId==='global'||!currentPartnerId){showOnetToast('Гонки','Предложить игру можно только в личном чате.');return;}
  const gameId=window.crypto?.randomUUID?window.crypto.randomUUID():'race-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    await sendRaceEvent({type:'offer',gameId,creatorId:String(myProfile.id),creatorName:String(myProfile.name||'Пользователь'),partnerId:String(currentPartnerId),partnerName:String(currentPartnerName||currentPartnerId),trackSeed:Math.floor(Math.random()*2147483000)+1});
    attachmentMenu?.classList.remove('show');
  }catch(error){console.error('Предложение гонки:',error);showOnetToast('Не удалось предложить гонку',error.message||'Попробуй ещё раз.');}
}
function racePlayerLabel(state,id){return String(id)===String(state.creatorId)?state.creatorName:state.partnerName;}
function renderRaceChallenge(state){
  if(!state?.card||!myProfile)return;
  const me=String(myProfile.id),other=String(state.creatorId)===me?String(state.partnerId):String(state.creatorId),own=state.results[me],rival=state.results[other];
  const fill=(box,label,result,isMe)=>{
    if(!box)return;box.replaceChildren();
    const name=document.createElement('strong');name.textContent=label;
    const score=document.createElement('span');score.className='golf-player-score';score.textContent=result?result.points.toLocaleString('ru-RU')+' очков':'Ожидает заезд';
    const detail=document.createElement('small');detail.textContent=result?'Время: '+result.seconds+' сек. · Дрифт: '+result.drift+' м':'Одна трасса для обоих игроков';
    box.append(name,score,detail);
    if(isMe&&!result){const play=document.createElement('button');play.type='button';play.className='golf-play-button';play.textContent='Играть';play.addEventListener('click',()=>openRaceGame(state.gameId));box.appendChild(play);}
    else if(isMe&&result){const done=document.createElement('span');done.className='golf-done-label';done.textContent='Вы проехали';box.appendChild(done);}
  };
  fill(state.card.querySelector('[data-race-player="own"]'),'Вы',own,true);
  fill(state.card.querySelector('[data-race-player="rival"]'),racePlayerLabel(state,other),rival,false);
  const note=state.card.querySelector('.golf-card-note'),winner=state.card.querySelector('.golf-winner');
  if(own&&rival){winner.textContent=(own.points===rival.points?'Ничья!':own.points>rival.points?'Вы победили!':racePlayerLabel(state,other)+' победил(а)!')+' Итог: '+own.points+' : '+rival.points;winner.hidden=false;note.textContent='Оба игрока завершили заезд.';}
  else{winner.hidden=true;note.textContent=own?'Ваш результат сохранён. Ждём заезд собеседника.':rival?racePlayerLabel(state,other)+' уже проехал(а). Теперь ваша очередь!':'Каждый проходит одну и ту же трассу отдельно. Побеждает лучший результат.';}
}
function handleRaceMessage(message,event){
  if(!event?.gameId)return;const gameId=String(event.gameId);let state=raceChallengeStates.get(gameId);
  if(event.type==='offer'){
    if(!state){state={gameId,creatorId:String(event.creatorId||message.sender_id),creatorName:String(event.creatorName||message.username||'Пользователь'),partnerId:String(event.partnerId||''),partnerName:String(event.partnerName||'Собеседник'),trackSeed:Number(event.trackSeed)||golfHashSeed(gameId),results:{},card:null};raceChallengeStates.set(gameId,state);}
    if(!state.card){
      const intro=document.createElement('div');intro.className='message system golf-intro';intro.textContent=state.creatorId===String(myProfile?.id)?'Вы предложили гоночный заезд':state.creatorName+' предложил(а) вам гонку';messagesDiv.appendChild(intro);
      const card=document.createElement('section');card.className='golf-challenge-card race-challenge-card';card.dataset.raceId=gameId;
      card.innerHTML='<div class="golf-card-heading"><span class="golf-card-mark">🏎️</span><div><strong>Одиночная игра</strong><small>Гонки · одна случайная трасса</small></div></div><p class="golf-card-note">У каждого будет отдельная попытка на одной и той же трассе. Наберите больше очков!</p><div class="golf-score-columns"><div class="golf-player-box" data-race-player="own"></div><div class="golf-player-box" data-race-player="rival"></div></div><div class="golf-winner" hidden></div>';
      messagesDiv.appendChild(card);state.card=card;
    }renderRaceChallenge(state);
  }else if(event.type==='result'&&state){const id=String(event.playerId||message.sender_id||'');if(id&&event.result&&!state.results[id]){state.results[id]=event.result;renderRaceChallenge(state);}}
}

const BEAT_AUDIO_URL = '/DJ%20HAI%20CENA%20%E2%80%94%20Not%20the%20One%20(Complete%20Version)%20(www.lightaudio.ru).m4a';
async function chooseBeatSong(){
  const picker=document.createElement('input');picker.type='file';picker.accept='audio/*,.mp3,.m4a,.wav,.aac,.ogg';picker.hidden=true;document.body.appendChild(picker);
  picker.addEventListener('change',async()=>{
    const file=picker.files?.[0];picker.remove();if(!file)return;
    if(file.size>80*1024*1024){showOnetToast('Слишком большой файл','Выбери песню размером до 80 МБ.');return;}
    showOnetToast('Анализируем песню','Ищем ударные, сильные доли и синкопы.');let context=null,objectUrl=null;
    try{
      const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)throw new Error('Браузер не поддерживает анализ аудио.');
      context=new AudioCtx();const buffer=await context.decodeAudioData(await file.arrayBuffer());
      const step=.025,samples=Math.floor(buffer.duration/step),channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
      const bands=Array.from({length:3},()=>new Float32Array(samples));
      for(let i=0;i<samples;i++){
        const from=Math.floor(i*step*buffer.sampleRate),to=Math.min(buffer.length,from+Math.floor(step*buffer.sampleRate));
        let low=0,mid=0,high=0,count=0;
        for(let ch=0;ch<channels.length;ch++){
          const data=channels[ch];let prev=0;
          for(let j=from;j<to;j+=3){const v=data[j]||0,d=v-prev;low+=v*v;mid+=d*d;high+=Math.abs(d-prev)*Math.abs(d-prev);prev=v;count++;}
        }
        bands[0][i]=Math.sqrt(low/Math.max(1,count));bands[1][i]=Math.sqrt(mid/Math.max(1,count));bands[2][i]=Math.sqrt(high/Math.max(1,count));
      }
      const flux=new Float32Array(samples);let mean=0;
      for(let i=2;i<samples;i++){flux[i]=Math.max(0,bands[0][i]-bands[0][i-2])*1.15+Math.max(0,bands[1][i]-bands[1][i-2])*.8+Math.max(0,bands[2][i]-bands[2][i-2])*.45;mean+=flux[i];}
      mean/=Math.max(1,samples-2);
      let variance=0;for(let i=2;i<samples;i++)variance+=(flux[i]-mean)**2;
      const threshold=mean+Math.sqrt(variance/Math.max(1,samples-2))*.48;
      const raw=[];let last=-20;
      for(let i=3;i<samples-3;i++){
        const local=Math.max(flux[i-2],flux[i-1],flux[i+1],flux[i+2]);
        if(flux[i]>threshold&&flux[i]>=local&&flux[i]>flux[i-1]&&flux[i]>flux[i+1]&&i-last>=9){raw.push({time:i*step,strength:flux[i],low:bands[0][i],high:bands[1][i]+bands[2][i]});last=i;}
      }
      // Add rhythmic subdivisions where the recording has clear energy, rather than a mechanical every-other-foot sequence.
      const peaks=raw.filter(p=>p.time>.08&&p.time<buffer.duration-.08);
      if(peaks.length<8){peaks.length=0;for(let t=.22;t<buffer.duration-.12;t+=.42)peaks.push({time:t,strength:1,low:1,high:1});}
      const sortedStrength=peaks.map(p=>p.strength).sort((x,y)=>x-y),median=sortedStrength[Math.floor(sortedStrength.length*.5)]||1;
      const seed=(file.size^Math.floor(buffer.duration*1000))>>>0;
      const random=()=>{let x=seedState=(seedState+0x6D2B79F5)|0;let t=x;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
      let seedState=seed,previousLane=-1,repeatLane=0;const notes=[];
      peaks.forEach((p,i)=>{
        const bassRatio=p.low/(p.low+p.high+.00001);
        let lane=bassRatio>.57?0:bassRatio<.39?1:(random()<.5?0:1);
        if(lane===previousLane){repeatLane++;if(repeatLane>=2&&random()<.78)lane=1-lane;}else repeatLane=0;
        previousLane=lane;
        const time=p.time+1.67,strength=p.strength/(median||1);
        notes.push({time,lane,id:i,duration:.08,done:false,holding:false});
        // Strong accents sometimes become a two-foot hit; softer syncopations add an off-beat note.
        if(strength>1.8&&random()<.08&&time+.09<buffer.duration+1.67){
          notes.push({time:time+.055,lane:1-lane,id:10000+i,duration:.07,done:false,holding:false});
        }else if(i<peaks.length-1){
          const gap=peaks[i+1].time-p.time;
          if(gap>.42&&gap<.9&&strength>1.05&&random()<.08){
            notes.push({time:time+gap*.5,lane:random()<.5?lane:1-lane,id:20000+i,duration:.07,done:false,holding:false});
          }
        }
      });
      notes.sort((a,b)=>a.time-b.time);
      objectUrl=URL.createObjectURL(file);
      openBeatGame('solo-song-'+Date.now(),{soloMode:true,notes,audioUrl:objectUrl,objectUrl,startDelay:1670,title:'СВОЯ ПЕСНЯ'});objectUrl=null;
    }catch(error){if(objectUrl)URL.revokeObjectURL(objectUrl);console.error('Beat song analysis:',error);showOnetToast('Не удалось обработать песню',error.message||'Попробуй другой аудиофайл.');}
    finally{if(context)context.close().catch(()=>{});}
  },{once:true});picker.click();
}
function startBeatAudio(g,start,overlay){
  g.audio.currentTime=0;
  if(g.audioContext?.state==='suspended')g.audioContext.resume().catch(()=>{});
  const audioNow=g.audioContext?.currentTime||0;
  if(g.audioGain&&g.audioContext){
    g.audioGain.gain.cancelScheduledValues(audioNow);
    g.audioGain.gain.setValueAtTime(g.fadeIn?0:1,audioNow);
    if(g.fadeIn)g.audioGain.gain.linearRampToValueAtTime(1,audioNow+2);
  }else{
    g.audio.volume=g.fadeIn?0:1;
    if(g.fadeIn){const startedAt=performance.now();const ramp=()=>{if(activeBeatGame!==g||g.finished||!g.started)return;const p=Math.min(1,(performance.now()-startedAt)/2000);g.audio.volume=p;if(p<1)requestAnimationFrame(ramp);};g.audio._onetFadeRaf=requestAnimationFrame(ramp);}
  }
  const playPromise=g.audio.play();
  if(playPromise&&typeof playPromise.catch==='function')playPromise.catch(error=>{
    console.error('Музыкальные пятки audio:',error);
    if(activeBeatGame===g&&!g.finished){g.started=false;g.audio.pause();start.hidden=false;overlay.querySelector('#beat-feedback').textContent='НЕ УДАЛОСЬ ВКЛЮЧИТЬ МУЗЫКУ';showOnetToast('Музыкальные пятки','Не удалось запустить музыку. Нажми «НАЧАТЬ» ещё раз.');}
  });
  g.started=true;g.startAt=performance.now();start.hidden=true;
  overlay.querySelector('#beat-feedback').textContent='ПОЕХАЛИ!';
  if(g.startDelay)g.startDelayTimer=setTimeout(()=>{if(activeBeatGame===g&&!g.finished)beatAnimate();},g.startDelay);
  else beatAnimate();
}
async function startBeatCameraTracking(g){
  const view=g.overlay.querySelector('.beat-camera-view'),video=view?.querySelector('video'),status=view?.querySelector('span'),start=g.overlay.querySelector('#beat-start');
  if(!view||!video)throw new Error('Не найдено окно камеры.');
  view.hidden=false;
  if(status)status.textContent='Включаем заднюю камеру. Покажи пальцы стопы и немного ноги 🦶.';
  let landmarker=null;
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:640},height:{ideal:480}},audio:false});
  if(activeBeatGame!==g){stream.getTracks().forEach(t=>t.stop());return;}
  g.cameraStream=stream;
  const cameraTrack=stream.getVideoTracks()[0];
  g.cameraTorch=false;
  const torchButton=document.createElement('button');
  torchButton.type='button';torchButton.className='beat-camera-torch';torchButton.textContent='☼ ФОНАРИК';
  view.appendChild(torchButton);
  const setTorch=async enabled=>{
    try{
      const capabilities=cameraTrack.getCapabilities?.();
      if(capabilities&&capabilities.torch===false)throw new Error('Фонарик не поддерживается камерой');
      await cameraTrack.applyConstraints({advanced:[{torch:!!enabled}]});
      g.cameraTorch=!!enabled;torchButton.classList.toggle('active',g.cameraTorch);
      torchButton.textContent=g.cameraTorch?'☼ ФОНАРИК ВКЛ':'☼ ФОНАРИК';
      if(status)status.textContent=g.cameraTorch?'Фонарик включён. Покажи пальцы стопы и немного ноги 🦶.':'Покажи пальцы стопы и немного ноги 🦶.';
      return true;
    }catch(error){
      g.cameraTorch=false;torchButton.classList.remove('active');torchButton.textContent='☼ НЕТ ФОНАРИКА';torchButton.disabled=true;
      if(status)status.textContent='На этом устройстве браузер не разрешает включить фонарик.';
      return false;
    }
  };
  torchButton.addEventListener('click',()=>setTorch(!g.cameraTorch));
  g.cameraCleanup=()=>{cancelAnimationFrame(g.cameraRaf);landmarker?.close();g.cameraStream?.getTracks().forEach(t=>t.stop());torchButton.remove();};
  video.srcObject=stream;await video.play();await setTorch(true);
  if(status)status.textContent='Загружаем распознавание стоп…';
  const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');
  const fileset=await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
  try{landmarker=await vision.PoseLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',delegate:'GPU'},runningMode:'VIDEO',numPoses:1});}
  catch(gpuError){landmarker=await vision.PoseLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'},runningMode:'VIDEO',numPoses:1});}
  if(activeBeatGame!==g){landmarker.close();return;}
  if(status)status.textContent='Покажи обе стопы: камере важны пальцы и сгибание передней части стопы.';
  const previous=[null,null],lastHit=[0,0];let lastDetect=0,visibleFrames=0,gameLaunched=false;
  const angleDelta=(a,b)=>{let d=a-b;while(d>Math.PI)d-=Math.PI*2;while(d< -Math.PI)d+=Math.PI*2;return Math.abs(d);};
  const frame=now=>{
    if(activeBeatGame!==g||g.finished)return;
    if(now-lastDetect>40&&video.readyState>=2){
      lastDetect=now;
      try{
        const p=landmarker.detectForVideo(video,now).landmarks?.[0];
        // Track the forefoot and ankle together: toe movement and foot flex both count.
        const feet=p?[[p[31],p[27]],[p[32],p[28]]]:null;
        const visible=feet?.map(([toe,ankle])=>{
          const inside=q=>q&&q.x>.002&&q.x<.998&&q.y>.002&&q.y<.998;
          const toeOk=inside(toe)&&(toe.visibility??1)>.075;
          const ankleOk=inside(ankle)&&(ankle.visibility??1)>.075;
          if(!toeOk||!ankleOk)return null;
          const dx=toe.x-ankle.x,dy=toe.y-ankle.y;
          return {x:toe.x,y:toe.y,angle:Math.atan2(dy,dx),span:Math.hypot(dx,dy)};
        })||[null,null];
        const bothFeet=visible.every(Boolean);
        if(!gameLaunched){
          visibleFrames=bothFeet?visibleFrames+1:0;
          if(bothFeet&&visibleFrames>=4){
            gameLaunched=true;
            if(status)status.textContent='Стопа распознана! Двигай или сгибай пальцы.';
            startBeatAudio(g,start,g.overlay);
          }
        }else{
          visible.forEach((point,lane)=>{
            if(!point){previous[lane]=null;return;}
            const old=previous[lane];
            if(old){
              const toeMove=Math.hypot(point.x-old.x,point.y-old.y);
              const flexMove=angleDelta(point.angle,old.angle);
              const spanMove=Math.abs(point.span-old.span);
              if((toeMove>.0038||flexMove>.035||spanMove>.006)&&now-lastHit[lane]>185&&g.started){
                lastHit[lane]=now;beatPress(lane);setTimeout(()=>beatRelease(lane),165);
              }
            }
            previous[lane]=point;
          });
        }
      }catch(e){console.warn('Pose frame:',e);}
    }
    g.cameraRaf=requestAnimationFrame(frame);
  };
  g.cameraRaf=requestAnimationFrame(frame);
}
function parseBeatEvent(content){
  if(typeof content!=='string'||!content.startsWith(ONET_BEAT_PREFIX))return null;
  try{const p=JSON.parse(content.slice(ONET_BEAT_PREFIX.length));return p&&typeof p==='object'?p:null;}catch(e){return null;}
}
async function sendBeatEvent(payload){
  const {data,error}=await db.from('messages').insert([{username:myProfile.name,content:ONET_BEAT_PREFIX+JSON.stringify(payload),chat_id:String(currentChatId),sender_id:String(myProfile.id)}]).select().single();
  if(error)throw error;
  if(data&&String(currentChatId)===String(data.chat_id))addMessageToScreen(data);
  if(data?.id&&Number(data.id)>Number(lastMessageId))lastMessageId=Number(data.id);
}
async function startBeatChallenge(){
  if(!myProfile)return;
  if(!currentChatId||currentChatId==='global'||!currentPartnerId){showOnetToast('Музыкальные пятки','Предложить игру можно только в личном чате.');return;}
  const gameId=window.crypto?.randomUUID?window.crypto.randomUUID():'beat-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    await sendBeatEvent({type:'offer',gameId,creatorId:String(myProfile.id),creatorName:String(myProfile.name||'Пользователь'),partnerId:String(currentPartnerId),partnerName:String(currentPartnerName||currentPartnerId),chartSeed:Math.floor(Math.random()*2147483000)+1,trackId:'63573671'});
    attachmentMenu?.classList.remove('show');
  }catch(e){console.error('Beat Rush offer:',e);showOnetToast('Не удалось предложить игру',e.message||'Попробуй ещё раз.');}
}
function beatPlayerLabel(state,id){return String(id)===String(state.creatorId)?state.creatorName:state.partnerName;}
function renderBeatChallenge(state){
  if(!state?.card||!myProfile)return;
  const me=String(myProfile.id),other=state.creatorId===me?state.partnerId:state.creatorId,own=state.results[me],rival=state.results[other];
  const fill=(box,label,result,isMe)=>{
    if(!box)return;box.replaceChildren();
    const name=document.createElement('strong');name.textContent=label;
    const score=document.createElement('span');score.className='golf-player-score';score.textContent=result?Number(result.points).toLocaleString('ru-RU')+' очков':'Ожидает прохождение';
    const detail=document.createElement('small');detail.textContent=result?'Точность: '+result.accuracy+'% · Серия: '+result.bestStreak:'Один и тот же музыкальный отрывок';
    box.append(name,score,detail);
    if(isMe&&!result){const play=document.createElement('button');play.type='button';play.className='golf-play-button';play.textContent='Играть';play.addEventListener('click',()=>openBeatGame(state.gameId));box.appendChild(play);}
    else if(isMe&&result){const done=document.createElement('span');done.className='golf-done-label';done.textContent='Вы прошли';box.appendChild(done);}
  };
  fill(state.card.querySelector('[data-beat-player="own"]'),'Вы',own,true);
  fill(state.card.querySelector('[data-beat-player="rival"]'),beatPlayerLabel(state,other),rival,false);
  const note=state.card.querySelector('.golf-card-note'),winner=state.card.querySelector('.golf-winner');
  if(own&&rival){winner.textContent=(own.points===rival.points?'Ничья!':own.points>rival.points?'Вы победили!':beatPlayerLabel(state,other)+' победил(а)!')+' Итог: '+own.points+' : '+rival.points;winner.hidden=false;note.textContent='Оба игрока завершили музыкальный раунд.';}
  else{winner.hidden=true;note.textContent=own?'Ваш результат сохранён. Ждём, пока собеседник закончит.':rival?beatPlayerLabel(state,other)+' уже сыграл(а). Теперь ваша очередь!':'Каждый проходит один и тот же музыкальный раунд отдельно. Наберите больше очков!';}
}
function handleBeatMessage(message,event){
  if(!event?.gameId)return;const id=String(event.gameId);let state=beatChallengeStates.get(id);
  if(event.type==='offer'){
    if(!state){state={gameId:id,creatorId:String(event.creatorId||message.sender_id),creatorName:String(event.creatorName||message.username||'Пользователь'),partnerId:String(event.partnerId||''),partnerName:String(event.partnerName||'Собеседник'),chartSeed:Number(event.chartSeed)||golfHashSeed(id),results:{},card:null};beatChallengeStates.set(id,state);}
    if(!state.card){
      const intro=document.createElement('div');intro.className='message system golf-intro';intro.textContent=state.creatorId===String(myProfile?.id)?'Вы предложили сыграть в «Музыкальные пятки»':state.creatorName+' предложил(а) сыграть в «Музыкальные пятки»';messagesDiv.appendChild(intro);
      const card=document.createElement('section');card.className='golf-challenge-card beat-challenge-card';card.dataset.beatId=id;
      card.innerHTML='<div class="golf-card-heading"><span class="golf-card-mark">🎵</span><div><strong>Одиночная игра</strong><small>Музыкальные пятки · Not The One</small></div></div><p class="golf-card-note">Лови ритм и нажимай нужную сторону. Каждый играет отдельно, результаты сравнятся после двух попыток.</p><div class="golf-score-columns"><div class="golf-player-box" data-beat-player="own"></div><div class="golf-player-box" data-beat-player="rival"></div></div><div class="golf-winner" hidden></div>';
      messagesDiv.appendChild(card);state.card=card;
    }
    renderBeatChallenge(state);
  }else if(event.type==='result'&&state){const player=String(event.playerId||message.sender_id||'');if(player&&event.result&&!state.results[player]){state.results[player]=event.result;renderBeatChallenge(state);}}
}
function beatRandom(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)|0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function beatChart(seed){
  const rnd=beatRandom(seed||1),notes=[],beat=60/143.55,offset=1.67;
  // Оставляем прежнюю короткую версию раунда: 125 основных долей.
  for(let i=0;i<125;i++){
    const time=offset+i*beat,dense=i%8===2||i%8===6;
    if(!dense&&i%4===3&&rnd()<.22)continue;
    notes.push({time,lane:rnd()<.5?0:1,id:i,duration:beat*.16,done:false,holding:false});
    if(dense&&rnd()<.82)notes.push({time:time+beat/2,lane:rnd()<.5?0:1,id:i+100,duration:beat*.14,done:false,holding:false});
  }
  return notes.sort((x,y)=>x.time-y.time);
}
function openBeatGame(gameId,soloConfig=null){
  const state=beatChallengeStates.get(String(gameId))||(soloConfig?{gameId:String(gameId),chartSeed:1,results:{}}:null);if(!state||!myProfile)return;
  if(!soloConfig&&state.results[String(myProfile.id)]){showOnetToast('Музыкальные пятки','Ты уже прошёл этот раунд.');return;}
  closeBeatGame();
  const overlay=document.createElement('div');overlay.id='onet-beat-overlay';overlay.className='onet-beat-overlay';
  overlay.innerHTML='<div class="onet-beat-shell"><header class="onet-beat-top"><button type="button" class="onet-beat-close" aria-label="Закрыть">×</button><div><strong>МУЗЫКАЛЬНЫЕ ПЯТКИ</strong><small>DJ HAI CENA · NOT THE ONE</small></div><span class="beat-score-pill" id="beat-score">0</span></header><div class="beat-camera-view" hidden><video autoplay muted playsinline></video><span>Ожидание камеры…</span></div><div class="beat-progress" aria-label="Прогресс раунда"><i class="active"></i><i></i><i></i><i></i><i></i><i></i></div><div class="beat-playfield-row"><div class="beat-board"><canvas id="beat-canvas" width="360" height="650"></canvas><div class="beat-feedback" id="beat-feedback">ГОТОВ?</div></div><aside class="beat-thermometer" id="beat-thermometer" data-temperature="warm" aria-label="Горизонтальный стеклянный термометр"><div class="beat-thermo-title"><span>ТЕМПЕРАТУРА</span><strong class="beat-thermo-value" id="beat-temp-value">+42°</strong></div><div class="beat-thermo-body"><div class="beat-thermo-bulb"><i id="beat-thermo-fill"></i></div><div class="beat-thermo-tube"><div class="beat-thermo-liquid"></div><div class="beat-thermo-pointer" id="beat-thermo-pointer"></div><div class="beat-thermo-ticks"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="beat-thermo-labels"><span>−1488°</span><span>0°</span><span>+42°</span></div></div></div><div class="beat-thermo-state" id="beat-temp-state">ЖАРКО</div></aside></div><div hidden aria-hidden="true"><span id="beat-left">0</span><span id="beat-streak">0</span></div><div class="beat-pad-row"><button type="button" class="beat-pad beat-left beat-foot" id="beat-left-pad" aria-label="Левая пятка"><svg viewBox="0 0 120 150" aria-hidden="true"><defs><linearGradient id="sole-left" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0e9ff"/><stop offset=".48" stop-color="#b99ce9"/><stop offset="1" stop-color="#7759b7"/></linearGradient></defs><g class="foot-shape"><ellipse cx="22" cy="24" rx="11" ry="16"/><ellipse cx="43" cy="15" rx="10" ry="16"/><ellipse cx="63" cy="13" rx="10" ry="16"/><ellipse cx="82" cy="20" rx="9" ry="15"/><ellipse cx="99" cy="34" rx="8" ry="13"/><path d="M22 43C7 54 8 85 17 111c8 24 26 31 47 28 24-3 40-20 42-45 2-23-8-45-24-54-17-10-44-9-60 3Z"/></g><g class="foot-face"><ellipse class="eye" cx="43" cy="77" rx="5" ry="8"/><ellipse class="eye" cx="77" cy="77" rx="5" ry="8"/><circle class="cheek" cx="27" cy="94" r="6"/><circle class="cheek" cx="93" cy="94" r="6"/><path class="mouth" d="M49 103Q60 114 72 103"/></g><path class="foot-sole-line" d="M25 119Q59 139 88 112"/></svg><span>LEFT</span></button><button type="button" class="beat-pad beat-right beat-foot" id="beat-right-pad" aria-label="Правая пятка"><svg viewBox="0 0 120 150" aria-hidden="true"><defs><linearGradient id="sole-right" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0e9ff"/><stop offset=".48" stop-color="#b99ce9"/><stop offset="1" stop-color="#7759b7"/></linearGradient></defs><g class="foot-shape"><ellipse cx="22" cy="24" rx="11" ry="16"/><ellipse cx="43" cy="15" rx="10" ry="16"/><ellipse cx="63" cy="13" rx="10" ry="16"/><ellipse cx="82" cy="20" rx="9" ry="15"/><ellipse cx="99" cy="34" rx="8" ry="13"/><path d="M22 43C7 54 8 85 17 111c8 24 26 31 47 28 24-3 40-20 42-45 2-23-8-45-24-54-17-10-44-9-60 3Z"/></g><g class="foot-face"><ellipse class="eye" cx="43" cy="77" rx="5" ry="8"/><ellipse class="eye" cx="77" cy="77" rx="5" ry="8"/><circle class="cheek" cx="27" cy="94" r="6"/><circle class="cheek" cx="93" cy="94" r="6"/><path class="mouth" d="M49 103Q60 114 72 103"/></g><path class="foot-sole-line" d="M25 119Q59 139 88 112"/></svg><span>RIGHT</span></button></div><button type="button" class="beat-start-button" id="beat-start">НАЧАТЬ</button><p class="beat-instruction">Нажимай нужную пятку, когда ромбик достигает линии.</p></div>';
  document.body.appendChild(overlay);
  const g=activeBeatGame={gameId:String(gameId),overlay,canvas:overlay.querySelector('#beat-canvas'),ctx:overlay.querySelector('#beat-canvas').getContext('2d'),notes:soloConfig?.notes||beatChart(state.chartSeed),started:false,finished:false,soloMode:!!soloConfig?.soloMode,cameraMode:!!soloConfig?.cameraMode,fadeIn:!!soloConfig?.audioUrl&&soloConfig?.fadeIn!==false,startDelay:soloConfig?.startDelay||0,startAt:0,raf:0,startDelayTimer:0,index:0,points:0,hits:0,misses:0,streak:0,bestStreak:0,judgements:{perfect:0,great:0,good:0},footFlash:[null,null],footMood:['normal','normal'],heldLanes:[false,false],activeHold:[null,null],audio:new Audio(soloConfig?.audioUrl||BEAT_AUDIO_URL),objectUrl:soloConfig?.objectUrl||null,cameraStream:null,cameraRaf:0,cameraCleanup:null};
  g.audio.preload='auto';g.audio.loop=false;g.audio.volume=1;
  try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(AudioCtx){g.audioContext=new AudioCtx();g.audioSource=g.audioContext.createMediaElementSource(g.audio);g.audioGain=g.audioContext.createGain();g.audioGain.gain.value=1;g.audioSource.connect(g.audioGain);g.audioGain.connect(g.audioContext.destination);}}catch(error){console.warn('Beat audio fade context unavailable:',error);}
  const remainingCounter=overlay.querySelector('#beat-left');if(remainingCounter)remainingCounter.textContent=String(g.notes.length);
  const close=()=>closeBeatGame();overlay.querySelector('.onet-beat-close').addEventListener('click',close);
  const start=overlay.querySelector('#beat-start');start.addEventListener('click',()=>{
    if(g.started||g.finished)return;
    if(g.cameraMode){
      start.hidden=true;
      overlay.querySelector('#beat-feedback').textContent='ПОСТАВЬ ОБЕ НОГИ В КАДР';
      startBeatCameraTracking(g).catch(error=>{
        console.error('Beat camera start:',error);
        if(activeBeatGame===g&&!g.finished){g.started=false;start.hidden=false;start.textContent='ПОПРОБОВАТЬ ЕЩЁ';overlay.querySelector('#beat-feedback').textContent='КАМЕРА НЕ ГОТОВА';}
      });
      return;
    }
    startBeatAudio(g,start,overlay);
  });
  [0,1].forEach(lane=>{
    const pad=overlay.querySelector(lane===0?'#beat-left-pad':'#beat-right-pad');
    pad.addEventListener('pointerdown',event=>{event.preventDefault();pad.setPointerCapture?.(event.pointerId);beatPress(lane);});
    ['pointerup','pointercancel','lostpointercapture'].forEach(type=>pad.addEventListener(type,()=>beatRelease(lane)));
  });
  const desktopBeat=window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if(desktopBeat) overlay.querySelector('.beat-instruction').textContent='Клавиши: Q (Й) — левая полоса · E (У) — правая полоса.';
  const beatKeyDown=e=>{
    if(!overlay.isConnected||!g.started||g.finished||e.altKey||e.ctrlKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||''))return;
    if(e.code==='KeyQ'||e.code==='KeyE'){e.preventDefault();beatPress(e.code==='KeyQ'?0:1);}
  };
  const beatKeyUp=e=>{if(e.code==='KeyQ')beatRelease(0);if(e.code==='KeyE')beatRelease(1);};
  const beatBlur=()=>{beatRelease(0);beatRelease(1);};
  window.addEventListener('keydown',beatKeyDown);
  window.addEventListener('keyup',beatKeyUp);
  window.addEventListener('blur',beatBlur);
  g.keyboardCleanup=()=>{window.removeEventListener('keydown',beatKeyDown);window.removeEventListener('keyup',beatKeyUp);window.removeEventListener('blur',beatBlur);};
  beatDraw(g,0);
}
function closeBeatGame(){const g=activeBeatGame;if(!g)return;g.finished=true;g.keyboardCleanup?.();if(g.audio?._onetFadeRaf)cancelAnimationFrame(g.audio._onetFadeRaf);if(g.raf)cancelAnimationFrame(g.raf);if(g.startDelayTimer)clearTimeout(g.startDelayTimer);g.cameraCleanup?.();if(g.audio){g.audio.pause();g.audio.currentTime=0;}if(g.objectUrl)URL.revokeObjectURL(g.objectUrl);g.overlay.remove();activeBeatGame=null;}
function updateBeatThermometer(g){
  const total=Math.max(1,g.notes?.length||1);
  // Every clean hit cools the glass; a miss pushes the liquid back toward heat.
  const balance=g.hits-g.misses;
  const temperature=Math.max(-1488,Math.min(42,Math.round(42-(balance/total)*1530)));
  const fill=g.overlay.querySelector('#beat-thermo-fill');
  const pointer=g.overlay.querySelector('#beat-thermo-pointer');
  const value=g.overlay.querySelector('#beat-temp-value');
  const state=g.overlay.querySelector('#beat-temp-state');
  const gauge=g.overlay.querySelector('#beat-thermometer');
  const level=Math.max(0,Math.min(1,(42-temperature)/1530));
  if(value)value.textContent=(temperature>0?'+':'−')+Math.abs(temperature)+'°';
  if(fill)fill.style.width=(level*100)+'%';
  if(pointer)pointer.style.left=(level*100)+'%';
  if(state)state.textContent=temperature<=-1300?'АБСОЛЮТНЫЙ МОРОЗ':temperature<=-900?'ГЛУБОКАЯ ЗАМЁРЗЛОСТЬ':temperature<=-400?'ЛЮТЫЙ ХОЛОД':temperature<0?'НИЖЕ НУЛЯ':temperature<=20?'ОСТЫВАЕТ':'ЖАРКО';
  if(gauge){
    gauge.dataset.temperature=temperature<=-1100?'deep-freeze':temperature<=-500?'freezing':temperature<0?'cold':'warm';
    gauge.style.setProperty('--beat-temp-level',level);
    gauge.style.setProperty('--beat-temp-progress',Math.max(0,Math.min(1,(42-temperature)/1530)));
  }
  g.overlay.classList.toggle('beat-subzero',temperature<0);
  g.overlay.classList.toggle('beat-deep-freeze',temperature<=-900);
}
function beatUpdateScore(g,lane,good,grade){
  const feedback=g.overlay.querySelector('#beat-feedback');
  const labels={IDEAL:'ХОЛОДЭО-ДУБЭО 🥶',VERY_COLD:'ОЧЕНЬ ХОЛОДНО 🥶',COLD:'ХОЛОДНО 😄',WARM:'ТЕПЛО 🥵',HOT:'ЖАРКО 🥵'};
  if(good){
    g.hits++;g.streak++;g.bestStreak=Math.max(g.bestStreak,g.streak);
    g.footFlash[lane]={until:Infinity,good:grade!=='HOT'&&grade!=='WARM'};g.footMood[lane]=grade==='HOT'?'cry':grade==='WARM'?'normal':'happy';setBeatFootState(g,lane,grade!=='HOT'&&grade!=='WARM',g.footMood[lane]);
    const score=grade==='IDEAL'?120:grade==='VERY_COLD'?100:grade==='COLD'?75:grade==='WARM'?25:5;
    const bucket=grade==='IDEAL'?'perfect':grade==='VERY_COLD'?'great':'good';
    g.judgements[bucket]++;g.points+=score+Math.min(50,g.streak*2);
    feedback.textContent=labels[grade]||grade;feedback.dataset.grade=grade.toLowerCase().replace('_','-');
    feedback.classList.remove('beat-feedback-pop');void feedback.offsetWidth;feedback.classList.add('beat-feedback-pop');
  }else{
    g.misses++;g.points=Math.max(0,g.points-15);g.streak=0;
    g.footFlash[lane]={until:Infinity,good:false};g.footMood[lane]='cry';setBeatFootState(g,lane,false,'cry');
    feedback.textContent=labels[grade]||'ЖАРКО 🥵';feedback.dataset.grade='miss';
  }
  if(!g.beatParticles)g.beatParticles=[];
  const particleColor=lane===0?'#ff8bc8':'#7ce6ff';
  for(let i=0;i<18;i++){const angle=(Math.PI*2*i/18)+Math.random()*.22,speed=0.45+Math.random()*1.25;g.beatParticles.push({time:g.audio.currentTime,x:lane===0?90:270,y:520,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,size:2+Math.random()*3,color:good?particleColor:'#ff6b78'});}
  g.overlay.querySelector('#beat-score').textContent=g.points.toLocaleString('ru-RU');
  const streakCounter=g.overlay.querySelector('#beat-streak');if(streakCounter)streakCounter.textContent=String(g.streak);
  updateBeatThermometer(g);
}
function beatPress(lane){
  const g=activeBeatGame;if(!g||!g.started||g.finished||g.heldLanes[lane])return;
  const pad=g.overlay.querySelector(lane===0?'#beat-left-pad':'#beat-right-pad');
  if(pad){pad.classList.remove('is-pressed');void pad.offsetWidth;pad.classList.add('is-pressed');setTimeout(()=>pad.classList.remove('is-pressed'),190);}
  const elapsed=g.audio.currentTime;
  const target=g.notes.filter(n=>!n.done&&n.lane===lane&&n.time>=elapsed-.22&&n.time<=elapsed+.22)
    .sort((x,y)=>Math.abs(x.time-elapsed)-Math.abs(y.time-elapsed))[0];
  g.heldLanes[lane]=true;
  if(!target){beatUpdateScore(g,lane,false,'MISS');return;}
  target.done=true;
  const accuracy=Math.abs(elapsed-target.time);
  const grade=accuracy<=.025?'IDEAL':accuracy<=.06?'VERY_COLD':accuracy<=.12?'COLD':accuracy<=.18?'WARM':'HOT';
  beatUpdateScore(g,lane,grade!=='WARM'&&grade!=='HOT',grade);
}
function beatRelease(lane){
  const g=activeBeatGame;if(!g)return;
  g.heldLanes[lane]=false;
  g.overlay.querySelector(lane===0?'#beat-left-pad':'#beat-right-pad')?.classList.remove('is-holding');
  const note=g.activeHold?.[lane];if(!note||note.done)return;
  const elapsed=g.audio.currentTime,end=note.time+note.duration;
  note.done=true;note.holding=false;g.activeHold[lane]=null;
  const accuracy=Math.abs(elapsed-end);
  beatUpdateScore(g,lane,accuracy<=.13,accuracy<=.045?'PERFECT':accuracy<=.085?'GREAT':'GOOD');
}
function beatDraw(g,elapsed){
  const ctx=g.ctx,w=360,h=650;ctx.clearRect(0,0,w,h);
  const bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#100d1c');bg.addColorStop(.55,'#1b1630');bg.addColorStop(1,'#100d1b');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  // Subtle stage lights and beat grid.
  for(let i=0;i<2;i++){const x=i?270:90,c=i?'#3ccfff':'#ff70b8';const halo=ctx.createRadialGradient(x,230,4,x,230,175);halo.addColorStop(0,c+'22');halo.addColorStop(1,c+'00');ctx.fillStyle=halo;ctx.fillRect(x-175,55,350,350);}
  const laneX=[90,270],laneW=146,top=20,bottom=592,hitY=520;
  for(let i=0;i<2;i++){
    const x=laneX[i]-laneW/2,accent=i?'#39c9ff':'#ff68b5';
    ctx.save();ctx.shadowColor=accent;ctx.shadowBlur=18;ctx.fillStyle='#171426';ctx.strokeStyle=accent+'88';ctx.lineWidth=2;
    roundRect(ctx,x,top,laneW,bottom-top,25);ctx.fill();ctx.stroke();ctx.restore();
    ctx.fillStyle='#ffffff08';roundRect(ctx,x+8,top+8,laneW-16,bottom-top-16,19);ctx.fill();
    ctx.setLineDash([3,13]);ctx.strokeStyle=accent+'55';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(laneX[i],top+30);ctx.lineTo(laneX[i],hitY-22);ctx.stroke();ctx.setLineDash([]);
    // Hit zone glows when this lane was just pressed.
    const flash=g.footFlash[i],on=flash&&flash.until>elapsed;
    ctx.save();ctx.shadowColor=on?(flash.good?'#42ff91':'#ff354d'):accent;ctx.shadowBlur=on?30:10;
    ctx.strokeStyle=on?(flash.good?'#59ffa0':'#ff5267'):accent+'aa';ctx.lineWidth=on?5:2;
    ctx.beginPath();ctx.moveTo(x+10,hitY);ctx.lineTo(x+laneW-10,hitY);ctx.stroke();ctx.restore();
  }
  if(!g.beatParticles)g.beatParticles=[];
  g.beatParticles=g.beatParticles.filter(p=>elapsed-p.time<.72);
  for(const p of g.beatParticles){
    const age=elapsed-p.time,life=Math.max(0,1-age/.72);
    ctx.save();ctx.globalAlpha=life;ctx.shadowColor=p.color;ctx.shadowBlur=14;
    ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x+p.vx*age*42,p.y+p.vy*age*42,Math.max(1,p.size*(.45+life*.55)),0,Math.PI*2);ctx.fill();ctx.restore();
  }
  for(const n of g.notes){if(n.done)continue;const y=hitY-(n.time-elapsed)*300;if(y<top-35||y>hitY+40)continue;const x=laneX[n.lane],color=n.lane?'#39caff':'#ff72b9';
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.shadowColor=color;ctx.shadowBlur=24;
    const gr=ctx.createLinearGradient(-14,-14,14,14);gr.addColorStop(0,'#ffffff');gr.addColorStop(.35,n.lane?'#9ceeff':'#ffc5e2');gr.addColorStop(1,color);ctx.fillStyle=gr;
    ctx.beginPath();ctx.roundRect(-14,-14,28,28,5);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#ffffffdd';ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#ffffffaa';ctx.beginPath();ctx.roundRect(-5,-5,10,10,2);ctx.fill();ctx.restore();
  }
  // Two large, clearly visible foot-shaped touch pads.
  // Feet are real interface controls below the rhythm lanes; canvas only draws notes.
}
function roundRect(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function setBeatFootState(g,lane,good,mood){
  const button=g.overlay.querySelector(lane===0?'#beat-left-pad':'#beat-right-pad');
  if(!button)return;
  button.classList.toggle('is-good',good);
  button.classList.toggle('is-bad',!good);
  button.dataset.mood=mood|| (good?'happy':'cry');
}
function drawBeatFoot(ctx,x,y,main,light,label,g,lane,elapsed){
  ctx.save();ctx.translate(x,y);
  const flash=g.footFlash[lane],active=flash&&flash.until>elapsed,good=active&&flash.good,bad=active&&!flash.good;
  const color=good?'#36e879':bad?'#ff3e56':main,deep=good?'#079a49':bad?'#bf1835':'#7252b6';
  const sole=ctx.createLinearGradient(-42,-55,45,78);
  sole.addColorStop(0,'#fff');sole.addColorStop(.16,good?'#e1ffed':bad?'#ffe5e8':'#e9ddff');sole.addColorStop(.55,color);sole.addColorStop(1,deep);
  ctx.save();ctx.shadowColor=color;ctx.shadowBlur=active?38:17;ctx.fillStyle=sole;ctx.strokeStyle='#ffffff9c';ctx.lineWidth=2;
  const toes=[[-30,-53,13,18],[-13,-62,12,19],[4,-65,11,18],[20,-59,10,16],[33,-48,9,14]];
  toes.forEach(([tx,ty,rx,ry])=>{ctx.beginPath();ctx.ellipse(tx,ty,rx,ry,-.08,0,Math.PI*2);ctx.fill();ctx.stroke();});
  ctx.beginPath();ctx.moveTo(-38,-31);ctx.bezierCurveTo(-49,-18,-49,12,-42,39);ctx.bezierCurveTo(-35,67,-17,80,2,79);ctx.bezierCurveTo(27,78,43,58,47,30);ctx.bezierCurveTo(51,2,45,-23,29,-34);ctx.bezierCurveTo(9,-45,-18,-43,-38,-31);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  ctx.save();ctx.strokeStyle='#ffffffa8';ctx.lineWidth=2;ctx.lineCap='round';
  [[-30,-42,-23,-29],[-13,-45,-10,-31],[4,-47,4,-32],[20,-43,17,-31],[33,-36,27,-26]].forEach(a=>{ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.quadraticCurveTo(a[0]+2,a[1]+6,a[2],a[3]);ctx.stroke();});
  ctx.strokeStyle='#ffffff55';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-33,4);ctx.quadraticCurveTo(-30,56,1,65);ctx.quadraticCurveTo(30,60,37,24);ctx.stroke();ctx.restore();
  const mood=g.footMood[lane]||'normal',face=good?'#075b35':bad?'#7b1024':'#38213c';ctx.fillStyle=face;ctx.strokeStyle=face;ctx.lineCap='round';ctx.lineJoin='round';
  if(mood==='happy'){
    [-15,15].forEach(ex=>{ctx.lineWidth=4;ctx.beginPath();ctx.arc(ex,1,7,Math.PI,0);ctx.stroke();});
    ctx.fillStyle='#ff9ab0';[-29,29].forEach(ex=>{ctx.beginPath();ctx.ellipse(ex,18,8,4,0,0,Math.PI*2);ctx.fill();});
    ctx.fillStyle=face;ctx.beginPath();ctx.ellipse(0,20,10,12,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.fillRect(-5,12,10,4);
  }else if(mood==='cry'){
    [-15,15].forEach(ex=>{ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(ex-5,-2);ctx.lineTo(ex+5,4);ctx.stroke();});
    ctx.fillStyle='#71dcff';[-15,15].forEach(ex=>{ctx.beginPath();ctx.ellipse(ex+3,18,3.5,8,0,0,Math.PI*2);ctx.fill();});
    ctx.fillStyle=face;ctx.beginPath();ctx.ellipse(0,27,7,9,0,0,Math.PI*2);ctx.fill();
  }else if(mood==='sad'){
    [-15,15].forEach(ex=>{ctx.lineWidth=4;ctx.beginPath();ctx.arc(ex,7,5,Math.PI,0);ctx.stroke();});
    ctx.lineWidth=3.5;ctx.beginPath();ctx.arc(0,34,9,Math.PI,Math.PI*2);ctx.stroke();
  }else{
    [-15,15].forEach(ex=>{ctx.fillStyle=face;ctx.beginPath();ctx.ellipse(ex,4,5.5,8,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(ex-1.5,1,1.8,0,Math.PI*2);ctx.fill();});
    ctx.fillStyle='#ff9ab0';[-29,29].forEach(ex=>{ctx.beginPath();ctx.ellipse(ex,17,7,4,0,0,Math.PI*2);ctx.fill();});
    ctx.strokeStyle=face;ctx.lineWidth=3.5;ctx.beginPath();ctx.arc(0,22,8,.15,Math.PI-.15);ctx.stroke();
  }
  if(active){ctx.save();ctx.strokeStyle=good?'#54ff9b':'#ff5369';ctx.lineWidth=5;ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=28;ctx.beginPath();ctx.ellipse(0,0,57,88,0,0,Math.PI*2);ctx.stroke();ctx.restore();}
  ctx.save();ctx.translate(0,95);ctx.fillStyle='#20192c';ctx.strokeStyle=color;ctx.lineWidth=2.5;roundRect(ctx,-58,-15,116,30,15);ctx.fill();ctx.stroke();ctx.fillStyle='#fff';ctx.font='900 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,0,0);ctx.restore();ctx.restore();
}
function beatAnimate(){
  const g=activeBeatGame;if(!g||g.finished||!g.started)return;
  const elapsed=g.audio.currentTime;
  for(const n of g.notes){if(n.done)continue;if(n.holding&&elapsed>=n.time+n.duration){n.done=true;n.holding=false;g.activeHold[n.lane]=null;g.heldLanes[n.lane]=false;g.overlay.querySelector(n.lane===0?'#beat-left-pad':'#beat-right-pad')?.classList.remove('is-holding');beatUpdateScore(g,n.lane,true,'PERFECT');}else if(!n.holding&&elapsed>n.time+.22){n.done=true;beatUpdateScore(g,n.lane,false,'HOT');}}
  const left=g.notes.filter(n=>!n.done).length;const remainingCounter=g.overlay.querySelector('#beat-left');if(remainingCounter)remainingCounter.textContent=String(left);
  g.overlay.querySelector('#beat-score').textContent=g.points.toLocaleString('ru-RU');
  beatDraw(g,elapsed);
  // Сохраняем прежнюю обрезку раунда по последней ноте.
  // Последние 2 секунды этой короткой версии плавно убавляем громкость.
  const lastNote=g.notes[g.notes.length-1];
  const finishAt=lastNote?lastNote.time+0.15+2:54;
  const fadeDuration=2,fadeStart=finishAt-fadeDuration;
  if(elapsed>=fadeStart){
    const fadeGain=Math.max(0,Math.min(1,(finishAt-elapsed)/fadeDuration));
    if(g.audioGain&&g.audioContext)g.audioGain.gain.setTargetAtTime(fadeGain,g.audioContext.currentTime,.035);
    else g.audio.volume=fadeGain;
  }
  if(g.audio.ended||elapsed>=finishAt){
    if(g.audioGain&&g.audioContext)g.audioGain.gain.setValueAtTime(0,g.audioContext.currentTime);else g.audio.volume=0;
    finishBeatGame();return;
  }
  g.raf=requestAnimationFrame(beatAnimate);
}
async function finishBeatGame(){
  const g=activeBeatGame;if(!g||g.finished)return;g.finished=true;if(g.raf)cancelAnimationFrame(g.raf);if(g.startDelayTimer)clearTimeout(g.startDelayTimer);g.cameraCleanup?.();if(g.audio){if(g.audioGain&&g.audioContext)g.audioGain.gain.setValueAtTime(0,g.audioContext.currentTime);else g.audio.volume=0;g.audio.pause();}
  const accuracy=g.hits+g.misses?Math.round(g.hits/(g.hits+g.misses)*100):0;
  const result={points:g.points,accuracy,bestStreak:g.bestStreak,hits:g.hits,misses:g.misses,perfect:g.judgements.perfect,great:g.judgements.great,good:g.judgements.good};
function showBeatFreezeEffect(g,accuracy){
  if(accuracy<72)return;
  const epic=accuracy>=97,deep=accuracy>=88;
  const level=epic?'freeze-epic':deep?'freeze-deep':'freeze-light';
  const effect=document.createElement('div');
  effect.className='beat-freeze-effect '+level;
  effect.setAttribute('aria-hidden','true');
  const snow=Array.from({length:epic?96:deep?72:48},(_,i)=>'<i class="beat-freeze-flake" style="--x:'+((i*47)%101)+'%;--delay:'+((i%17)*-.19)+'s;--size:'+(2+(i%7)*1.6)+'px;--drift:'+(((i*29)%100)-50)+'px;--fall:'+(2.2+(i%8)*.32)+'s"></i>').join('');
  const icicles=Array.from({length:epic?25:deep?19:13},(_,i)=>'<i class="beat-icicle" style="--ice-x:'+((i*41)%101)+'%;--ice-h:'+(30+(i*23)%100)+'px;--ice-delay:'+((i%9)*.11)+'s"></i>').join('');
  const shards=Array.from({length:epic?18:deep?13:8},(_,i)=>'<i class="beat-ice-shard" style="--shard-x:'+((i*61)%101)+'%;--shard-y:'+((i*37)%101)+'%;--shard-r:'+((i*47)%360)+'deg;--shard-delay:'+((i%8)*.075)+'s;--shard-size:'+(18+(i%5)*13)+'px"></i>').join('');
  const cracks=Array.from({length:12},(_,i)=>'<i class="beat-ice-crack" style="--crack-angle:'+(i*30)+'deg;--crack-delay:'+(i*.045)+'s"></i>').join('');
  effect.innerHTML='<div class="beat-freeze-flash"></div><div class="beat-freeze-shockwave"></div><div class="beat-frost-wash"></div><div class="beat-frost-glass"></div><div class="beat-frost-corner frost-left"></div><div class="beat-frost-corner frost-right"></div><div class="beat-ice-cracks">'+cracks+'</div><div class="beat-ice-shards">'+shards+'</div><div class="beat-freeze-snow">'+snow+'</div><div class="beat-icicles">'+icicles+'</div><div class="beat-freeze-title-wrap"><div class="beat-freeze-kicker">'+(epic?'РЕКОРДНЫЙ ХОЛОД':deep?'ТЕМПЕРАТУРА УПАЛА':'МОРОЗНЫЙ ФИНИШ')+'</div><div class="beat-freeze-label">'+(epic?'−1488° · ВСЁ ЗАМЁРЗЛО':deep?'ГЛУБОКАЯ ЗАМЁРЗЛОСТЬ':'ЛЁД СКОВАЛ ПОЛЕ')+'</div><div class="beat-freeze-subtitle">'+(epic?'НЕВЕРОЯТНО! ТЫ ЗАМОРОЗИЛ ВСЁ ВОКРУГ':'ТВОЯ ТОЧНОСТЬ ПРЕВРАТИЛА ИГРУ В ЛЁД')+'</div></div>';
  g.overlay.appendChild(effect);
  g.overlay.classList.add('has-beat-freeze');
}
  const rating=accuracy>=97?{text:'ХОЛОДЭО-ДУБЭО 🥶',kind:'ideal'}:accuracy>=88?{text:'ОЧЕНЬ ХОЛОДНО 🥶',kind:'very-cold'}:accuracy>=72?{text:'ХОЛОДНО 😄',kind:'cold'}:accuracy>=52?{text:'ТЕПЛО 🥵',kind:'warm'}:{text:'ЖАРКО 🥵',kind:'hot'};
  g.overlay.querySelector('#beat-feedback').textContent=rating.text;
  showBeatFreezeEffect(g,accuracy);
  g.overlay.querySelector('#beat-start').hidden=true;
  const stamp=document.createElement('div');stamp.className='beat-result-stamp '+rating.kind;stamp.textContent=rating.text;g.overlay.querySelector('.beat-board').appendChild(stamp);
  const button=document.createElement('button');button.className='beat-start-button';button.textContent='Сохраняем результат…';button.disabled=true;g.overlay.querySelector('.onet-beat-shell').appendChild(button);
  if(g.soloMode){
    void saveGameBest('beat', result.points);
    button.disabled=false;button.textContent='Готово · '+result.points+' очков';
    button.addEventListener('click',closeBeatGame,{once:true});
    return;
  }
  try{
    await sendBeatEvent({type:'result',gameId:g.gameId,playerId:String(myProfile.id),result});
    void saveGameBest('beat', result.points);
    const state=beatChallengeStates.get(g.gameId);if(state){state.results[String(myProfile.id)]=result;renderBeatChallenge(state);}
    button.disabled=false;button.textContent='Готово · '+result.points+' очков';
    button.addEventListener('click',closeBeatGame,{once:true});
    showOnetToast('Музыкальные пятки','Результат автоматически сохранён!');
  }catch(e){button.disabled=false;button.textContent='Повторить сохранение';button.addEventListener('click',async()=>{button.disabled=true;g.finished=false;await finishBeatGame();},{once:true});showOnetToast('Ошибка сохранения',e.message||'Попробуй ещё раз.');g.finished=true;}
}

function raceRandom(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)|0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function raceTrack(seed){
  const rnd=raceRandom(seed||1);
  // Long, broad circuit with clearly visible medium-radius bends.
  const phaseA=rnd()*Math.PI*2,phaseB=rnd()*Math.PI*2,phaseC=rnd()*Math.PI*2,phaseD=rnd()*Math.PI*2;
  const points=[],count=1200;
  for(let i=0;i<count;i++){
    const angle=-Math.PI/2+i/count*Math.PI*2;
    const radius=2580+Math.sin(angle*3+phaseA)*250+Math.sin(angle*5+phaseB)*155+Math.sin(angle*8+phaseC)*78+Math.sin(angle*11+phaseD)*32;
    points.push({x:2800+Math.cos(angle)*radius*1.34,y:2800+Math.sin(angle)*radius*1.62});
  }
  let length=0;
  for(let i=0;i<points.length;i++){
    const p=points[i],n=points[(i+1)%points.length];
    p.tx=n.x-p.x;p.ty=n.y-p.y;
    const len=Math.hypot(p.tx,p.ty)||1;
    p.tx/=len;p.ty/=len;p.length=len;p.distance=length;length+=len;
  }
  return {points,length};
}

// Оригинальные процедурные звуки гонок на Web Audio API.
// Все эффекты синтезируются локально: никаких внешних файлов и запросов.
function openCrusherGame(){
 const old=document.getElementById('onet-crusher-overlay');if(old)old.remove();
 const el=document.createElement('div');el.id='onet-crusher-overlay';el.className='crusher-overlay';
 el.innerHTML='<div class="crusher-shell"><header><button class="crusher-close" type="button">×</button><div><b>🚜 КРУШИТЬ ВСЁ</b><small>ГОРОДСКОЙ ЗАЕЗД · 60 СЕКУНД</small></div><strong id="crusher-time">60</strong></header><div class="crusher-stats"><span>РАЗРУШЕНО <b id="crusher-count">0</b></span><span>ОЧКИ <b id="crusher-score">0</b></span><span>СКОРОСТЬ <b id="crusher-speed">0</b></span></div><canvas id="crusher-canvas" width="420" height="560"></canvas><div class="crusher-controls"><div class="crusher-pedals"><button data-k="gas" type="button">▲<small>ВПЕРЁД</small></button><button data-k="reverse" type="button">▼<small>НАЗАД</small></button></div><div class="crusher-wheel-wrap"><div class="crusher-wheel" id="crusher-wheel"><i></i><i></i><i></i><b></b></div><small>РУЛЬ</small></div></div><p>Крути руль и дави на газ. Чтобы снести дом, въедь в него и проедь сквозь стены!</p><div id="crusher-end" hidden><b>ВРЕМЯ ВЫШЛО!</b><strong id="crusher-final"></strong><button id="crusher-again" type="button">ЕЩЁ РАЗ</button></div></div>';
 document.body.appendChild(el);
 const c=el.querySelector('canvas'),x=c.getContext('2d'),build=[],people=[],cars=[],decor=[],particles=[],dust=[],blood=[];
 let seed=9341;const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
 const pick=a=>a[Math.floor(rand()*a.length)];
 const colors=['#c9b99f','#9fb0b6','#c6a18b','#b8b4a8','#d3c18d','#a9b5a0','#b68e82','#c4cbd0','#d6aa69','#8fa4a8'];
 for(let j=-25;j<=25;j++)for(let i=-25;i<=25;i++)for(let k=0;k<2;k++){
  const w=104+rand()*74,h=100+rand()*76,bx=i*440+(k?150:-145),by=j*440+(k?145:-145);
  build.push({x:bx-w/2,y:by-h/2,w,h,hp:100,maxHp:100,color:pick(colors),kind:Math.floor(rand()*5),floors:2+Math.floor(rand()*5),seed:rand()*1000,dead:false,rubble:[],score:100+Math.floor(rand()*100)});
 }
 // Busy pedestrian streets: several people on every road corridor.
 for(let i=0;i<360;i++){
  const vertical=rand()<.5,lane=(rand()-.5)*88,alongX=440+(rand()-.5)*4400,alongY=220+(rand()-.5)*4400,roadX=Math.round(alongX/440)*440,roadY=Math.round(alongY/440)*440;
  people.push({x:vertical?roadX+lane:alongX,y:vertical?alongY:roadY+lane,a:rand()*6.28,v:13+rand()*28,shirt:pick(['#e74c3c','#f0c431','#3488c8','#f4f0e8','#39a66b','#9b63c9','#f08a32','#e45ca7','#32b9b2']),phase:rand()*6});
 }
 // Traffic on the avenues, moving continuously and avoiding the player.
 for(let i=0;i<30;i++){
  const vertical=rand()<.5,road=(Math.floor(rand()*51)-25)*440+(rand()-.5)*62,along=(rand()-.5)*22000;
  cars.push({x:vertical?road:along,y:vertical?along:road,a:vertical?(rand()<.5?0:Math.PI):(rand()<.5?Math.PI/2:-Math.PI/2),v:35+rand()*65,vertical,color:pick(['#e0e5e8','#d94d3f','#3477ad','#e6b83e','#333b42','#5d9c69','#b8a2c9']),w:25,h:43});
 }
 for(let j=-25;j<=25;j++)for(let i=-25;i<=25;i++){
  const cx=i*440,cy=j*440;
  for(let n=0;n<3;n++)for(let side of [-1,1]){
   const vertical=rand()<.5,off=(rand()-.5)*64,curb=112+rand()*22;
   decor.push({type:pick(['tree','lamp','bench','hydrant','bin']),x:vertical?cx+side*curb:cx+off,y:vertical?cy+off:cy+side*curb,scale:.7+rand()*.7,phase:rand()*6});
  }
 }
 const g={x:440,y:220,a:0,v:0,gas:false,reverse:false,steer:0,steerTarget:0,score:0,count:0,t:60,last:performance.now(),raf:0,done:false,shake:0,hitCooldown:0};
 const end=()=>{g.done=true;cancelAnimationFrame(g.raf);el.querySelector('#crusher-final').textContent=g.score+' очков · зданий разрушено: '+g.count;el.querySelector('#crusher-end').hidden=false;};
 const close=()=>{g.done=true;cancelAnimationFrame(g.raf);window.removeEventListener('keydown',kd);window.removeEventListener('keyup',ku);window.removeEventListener('blur',bl);el.remove();};
 el.querySelector('.crusher-close').onclick=close;el.querySelector('#crusher-again').onclick=()=>{close();openCrusherGame();};
 const keys={ArrowUp:'gas',KeyW:'gas',ArrowDown:'reverse',KeyS:'reverse'};
 const kd=e=>{if(keys[e.code]){e.preventDefault();g[keys[e.code]]=true;}if(e.code==='ArrowLeft'||e.code==='KeyA')g.steerTarget=-1;if(e.code==='ArrowRight'||e.code==='KeyD')g.steerTarget=1;};
 const ku=e=>{if(keys[e.code])g[keys[e.code]]=false;if(['ArrowLeft','KeyA','ArrowRight','KeyD'].includes(e.code))g.steerTarget=0;};
 const bl=()=>{g.gas=g.reverse=false;g.steerTarget=0;};
 window.addEventListener('keydown',kd);window.addEventListener('keyup',ku);window.addEventListener('blur',bl);
 el.querySelectorAll('[data-k]').forEach(b=>{const k=b.dataset.k;b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture?.(e.pointerId);g[k]=true;};['pointerup','pointercancel','lostpointercapture'].forEach(v=>b.addEventListener(v,()=>g[k]=false));});
 const wheel=el.querySelector('#crusher-wheel');let wheelLast=0;
 wheel.addEventListener('pointerdown',e=>{e.preventDefault();wheel.setPointerCapture?.(e.pointerId);wheelLast=e.clientX;});
 wheel.addEventListener('pointermove',e=>{if(!wheel.hasPointerCapture?.(e.pointerId))return;const r=wheel.getBoundingClientRect();g.steerTarget=Math.max(-1,Math.min(1,(e.clientX-(r.left+r.width/2))/(r.width*.62)));});
 const wheelReset=()=>g.steerTarget=0;['pointerup','pointercancel','lostpointercapture'].forEach(v=>wheel.addEventListener(v,wheelReset));
 const spawnPerson=p=>{const vertical=rand()<.5,lane=(rand()-.5)*88,alongX=g.x+(rand()-.5)*4400,alongY=g.y+(rand()-.5)*4400,roadX=Math.round(alongX/440)*440,roadY=Math.round(alongY/440)*440;p.x=vertical?roadX+lane:alongX;p.y=vertical?alongY:roadY+lane;p.a=rand()*6.28;p.v=13+rand()*28;};
 const burst=(bx,by,n,color)=>{for(let q=0;q<n;q++){const a=rand()*Math.PI*2,s=35+rand()*210;particles.push({x:bx,y:by,vx:Math.cos(a)*s,vy:Math.sin(a)*s-35,life:.45+rand()*.8,max:1.25,r:2+rand()*7,color,rot:rand()*6});}};
 function draw(){
  x.clearRect(0,0,420,560);x.save();x.translate(210,280);x.rotate(-g.a);x.translate(-g.x,-g.y);x.fillStyle='#84966e';x.fillRect(g.x-2600,g.y-2600,5200,5200);
  // The camera follows the bulldozer and rotates with its heading; the road grid continues beyond the old map edge.
  const roadMinX=Math.floor((g.x-620)/440)*440,roadMaxX=g.x+620,roadMinY=Math.floor((g.y-620)/440)*440,roadMaxY=g.y+620;
  for(let n=roadMinX;n<=roadMaxX;n+=440){x.fillStyle='#555d60';x.fillRect(n-72,roadMinY-80,144,roadMaxY-roadMinY+160);x.fillStyle='#d5d0b6';for(let z=roadMinY-80;z<roadMaxY+80;z+=92)x.fillRect(n-2,z,4,34);x.fillStyle='#c2b9a2';x.fillRect(n-77,roadMinY-80,5,roadMaxY-roadMinY+160);x.fillRect(n+72,roadMinY-80,5,roadMaxY-roadMinY+160);}
  for(let n=roadMinY;n<=roadMaxY;n+=440){x.fillStyle='#555d60';x.fillRect(roadMinX-80,n-72,roadMaxX-roadMinX+160,144);x.fillStyle='#d5d0b6';for(let z=roadMinX-80;z<roadMaxX+80;z+=92)x.fillRect(z,n-2,34,4);x.fillStyle='#c2b9a2';x.fillRect(roadMinX-80,n-77,roadMaxX-roadMinX+160,5);x.fillRect(roadMinX-80,n+72,roadMaxX-roadMinX+160,5);}
  // parks and street furniture
  for(const d of decor){if(Math.abs(d.x-g.x)>850||Math.abs(d.y-g.y)>850)continue;x.save();x.translate(d.x,d.y);x.scale(d.scale,d.scale);if(d.type==='tree'){x.fillStyle='#65523c';x.fillRect(-3,0,6,13);x.fillStyle='#315f3d';x.beginPath();x.arc(0,-5,13,0,7);x.fill();x.fillStyle='#4e8650';x.beginPath();x.arc(-5,-10,7,0,7);x.fill();}else if(d.type==='lamp'){x.fillStyle='#3c4240';x.fillRect(-2,-16,4,32);x.fillStyle='#f7e6a5';x.beginPath();x.arc(0,-18,4,0,7);x.fill();}else if(d.type==='bench'){x.fillStyle='#684d37';x.fillRect(-11,-3,22,6);x.fillStyle='#4c5550';x.fillRect(-9,3,3,7);x.fillRect(6,3,3,7);}else if(d.type==='hydrant'){x.fillStyle='#d5b45b';x.beginPath();x.roundRect(-4,-7,8,14,3);x.fill();x.fillRect(-6,-3,12,4);x.fillStyle='#f0d98a';x.fillRect(-2,-9,4,3);}else{x.fillStyle='#39494a';x.beginPath();x.roundRect(-5,-7,10,14,2);x.fill();}x.restore();}
  for(const b of build){
   if(Math.abs(b.x-g.x)>900||Math.abs(b.y-g.y)>900)continue;
   if(b.dead){x.fillStyle='#756f64';x.fillRect(b.x,b.y,b.w,b.h);x.fillStyle='#5e5a52';x.fillRect(b.x+5,b.y+5,b.w-10,b.h-10);for(const r of b.rubble){x.save();x.translate(r.x,r.y);x.rotate(r.a);x.fillStyle=r.color;x.fillRect(-r.s/2,-r.s/2,r.s,r.s*.65);x.restore();}x.fillStyle='#c2b49b';for(let q=0;q<12;q++){x.fillRect(b.x+((q*37)%b.w),b.y+((q*23)%b.h),8,6);}continue;}
   // shadow, walls, roof, architectural variation
   x.fillStyle='#3c4140';x.fillRect(b.x+7,b.y+9,b.w,b.h);x.fillStyle=b.color;x.fillRect(b.x,b.y,b.w,b.h);
   x.fillStyle='#77756d';x.fillRect(b.x+4,b.y+4,b.w-8,8);x.fillStyle='#b8b2a5';
   if(b.kind===0){x.fillStyle='#6d7476';x.fillRect(b.x+8,b.y+8,b.w-16,b.h-16);x.fillStyle=b.color;x.fillRect(b.x+13,b.y+13,b.w-26,b.h-26);}
   if(b.kind===1){x.fillStyle='#9b5142';x.fillRect(b.x,b.y,b.w,12);x.fillRect(b.x,b.y+b.h-12,b.w,12);}
   if(b.kind===2){x.fillStyle='#62696a';x.fillRect(b.x+b.w*.35,b.y+8,b.w*.3,b.h-16);}
   if(b.kind===3){x.fillStyle='#d6cbb4';x.fillRect(b.x+8,b.y+8,b.w-16,9);}
   if(b.kind===4){x.fillStyle='#777e78';x.fillRect(b.x+10,b.y+10,b.w-20,b.h-20);}
   for(let q=13;q<b.w-9;q+=25)for(let z=18;z<b.h-12;z+=25){x.fillStyle=b.hp<65?'#4e5556':'#b8d5d9';x.fillRect(b.x+q,b.y+z,12,10);x.fillStyle='#68797b';x.fillRect(b.x+q+5,b.y+z,2,10);}
   // roof units, awnings and signs
   x.fillStyle='#5a6060';x.fillRect(b.x+b.w*.2,b.y+b.h*.18,18,12);x.fillRect(b.x+b.w*.68,b.y+b.h*.62,22,14);
   if(b.kind===1){x.fillStyle='#f1d6a0';x.fillRect(b.x+8,b.y+b.h-17,b.w-16,8);}
   if(b.hp<100){x.strokeStyle='#443b35';x.lineWidth=3;x.beginPath();x.moveTo(b.x+15,b.y+10);x.lineTo(b.x+30,b.y+38);x.lineTo(b.x+19,b.y+61);x.lineTo(b.x+43,b.y+79);x.stroke();x.beginPath();x.moveTo(b.x+b.w-18,b.y+20);x.lineTo(b.x+b.w-42,b.y+45);x.stroke();x.fillStyle='#f0a43a';x.fillRect(b.x,b.y-8,b.w*b.hp/100,5);}
  }
  for(const car of cars){if(Math.abs(car.x-g.x)>850||Math.abs(car.y-g.y)>850)continue;x.save();x.translate(car.x,car.y);x.rotate(car.a);x.fillStyle='#252b2d';x.fillRect(-car.w/2-3,-car.h/2+5,car.w+6,car.h-10);x.fillStyle=car.color;x.fillRect(-car.w/2,-car.h/2,car.w,car.h);x.fillStyle='#9bb7c0';x.fillRect(-car.w/2+4,-car.h/2+8,car.w-8,11);x.fillRect(-car.w/2+4,4,car.w-8,10);x.fillStyle='#f7e7b5';x.fillRect(-car.w/2+3,-car.h/2,5,4);x.fillRect(car.w/2-8,-car.h/2,5,4);x.restore();}
  for(const p of people){if(Math.abs(p.x-g.x)>850||Math.abs(p.y-g.y)>850)continue;x.save();x.translate(p.x,p.y);x.rotate(p.a);x.fillStyle='#d6a98a';x.beginPath();x.arc(0,-6,4,0,7);x.fill();x.fillStyle=p.shirt;x.fillRect(-4,-2,8,11);x.strokeStyle='#252b30';x.lineWidth=2;x.beginPath();x.moveTo(-2,8);x.lineTo(-5,14);x.moveTo(2,8);x.lineTo(5,14);x.stroke();x.restore();}
  for(const s of blood){x.globalAlpha=Math.max(0,s.life/s.max)*.72;x.fillStyle='#8f171b';x.beginPath();x.ellipse(s.x,s.y,s.r*1.35,s.r*.72,s.a,0,Math.PI*2);x.fill();for(const dot of s.dots){x.beginPath();x.arc(s.x+dot.dx,s.y+dot.dy,dot.r,0,Math.PI*2);x.fill();}x.globalAlpha=1;}
  for(const p of particles){x.globalAlpha=Math.max(0,p.life/p.max);x.fillStyle=p.color;x.save();x.translate(p.x,p.y);x.rotate(p.rot);x.fillRect(-p.r/2,-p.r/2,p.r,p.r*.7);x.restore();x.globalAlpha=1;}
  for(const p of dust){x.globalAlpha=Math.max(0,p.life);x.fillStyle='#c9bca1';x.beginPath();x.arc(p.x,p.y,p.r*(1.4-p.life*.4),0,7);x.fill();x.globalAlpha=1;}
  // Draw the bulldozer in camera space so it stays centered and upright while the city rotates beneath it.
  x.restore();
  x.save();x.translate(210,280);x.fillStyle='#20272a';x.fillRect(-25,-27,11,56);x.fillRect(14,-27,11,56);x.fillStyle='#b87918';x.fillRect(-17,-31,34,62);x.fillStyle='#e7b22f';x.fillRect(-14,-27,28,52);x.fillStyle='#34484d';x.fillRect(-11,-18,22,18);x.fillStyle='#a8c7ce';x.fillRect(-9,-16,18,6);x.fillStyle='#20272a';x.fillRect(-31,27,62,9);x.fillStyle='#d9dce0';x.fillRect(-34,29,68,5);x.fillStyle='#fff0a5';x.fillRect(-12,20,7,4);x.fillRect(5,20,7,4);x.restore();
 }
 function tick(now){
  if(g.done)return;const dt=Math.min(.04,(now-g.last)/1000);g.last=now;g.t=Math.max(0,g.t-dt);
  const accel=g.gas?245:0,rev=g.reverse?-205:0;
  if(accel)g.v=Math.min(205,g.v+accel*dt);else if(rev)g.v=Math.max(-82,g.v+rev*dt);else g.v*=Math.max(0,1-dt*1.05);
  g.steer+=(g.steerTarget-g.steer)*Math.min(1,dt*5.2);
  if(Math.abs(g.v)>2)g.a+=g.steer*dt*(.52+Math.abs(g.v)/420)*Math.sign(g.v);
  const nx=g.x+Math.sin(g.a)*g.v*dt,ny=g.y-Math.cos(g.a)*g.v*dt;
  let touching=null;
  for(const b of build){if(b.dead||Math.abs(b.x-nx)>150||Math.abs(b.y-ny)>150)continue;const cx=Math.max(b.x,Math.min(nx,b.x+b.w)),cy=Math.max(b.y,Math.min(ny,b.y+b.h));if(Math.hypot(nx-cx,ny-cy)<34){touching=b;break;}}
  if(touching&&Math.abs(g.v)>18){
   const dmg=Math.abs(g.v)*dt*.95+dt*13;touching.hp=Math.max(0,touching.hp-dmg);
   g.score+=Math.round(dmg*.18);g.shake=Math.max(g.shake,.16);
   if(rand()<.85)burst(nx,ny,2,pick(['#b9a58b','#d7c6a8','#7d7770','#e4d8c5']));
   if(rand()<.8)dust.push({x:nx+(rand()-.5)*36,y:ny+(rand()-.5)*36,r:8+rand()*9,life:.8});
   // The bulldozer pushes into the structure and chews through it instead of bouncing off.
   g.x=nx;g.y=ny;g.v*=.985;
   if(touching.hp<=0){touching.dead=true;g.count++;g.score+=touching.score;touching.rubble=[];for(let q=0;q<26;q++)touching.rubble.push({x:touching.x+rand()*touching.w,y:touching.y+rand()*touching.h,s:5+rand()*19,a:rand()*6.28,color:pick(['#b8aa91','#8b8980','#d2c3a9','#686b68','#a57d60'])});burst(nx,ny,54,'#c7b49a');burst(nx,ny,22,'#77736d');g.shake=.55;}
  }else{g.x=nx;g.y=ny;}
  // No invisible perimeter wall: the player can drive past the original city bounds.
  // Traffic keeps circulating on city avenues.
  for(const car of cars){if(car.vertical){car.y+=car.v*dt;if(car.y>11200)car.y=-11200;}else{car.x+=car.v*dt;if(car.x>11200)car.x=-11200;}if(Math.hypot(car.x-g.x,car.y-g.y)<36&&g.hitCooldown<=0){g.v*=.82;g.hitCooldown=.45;burst(car.x,car.y,10,'#c8d0d2');}}
  g.hitCooldown=Math.max(0,g.hitCooldown-dt);
  for(const p of people){p.x+=Math.cos(p.a)*p.v*dt;p.y+=Math.sin(p.a)*p.v*dt;if(rand()<dt*.75)p.a+=(rand()-.5)*2.1;if(Math.hypot(p.x-g.x,p.y-g.y)<35&&Math.abs(g.v)>24){burst(p.x,p.y,13,pick(['#a71920','#c52b2e','#8f171b']));const stain={x:p.x,y:p.y,r:5+rand()*5,a:rand()*Math.PI,max:7,life:7,dots:[]};for(let z=0;z<5;z++)stain.dots.push({dx:(rand()-.5)*23,dy:(rand()-.5)*19,r:1+rand()*2.2});blood.push(stain);if(blood.length>45)blood.shift();spawnPerson(p);}}
  for(let i=blood.length-1;i>=0;i--){blood[i].life-=dt;if(blood[i].life<=0)blood.splice(i,1);}
  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=210*dt;p.vx*=.985;p.life-=dt;if(p.life<=0)particles.splice(i,1);}
  for(let i=dust.length-1;i>=0;i--){const p=dust[i];p.y-=18*dt;p.life-=dt*1.25;if(p.life<=0)dust.splice(i,1);}
  if(Math.abs(g.v)>35&&rand()<dt*15)dust.push({x:g.x+(rand()-.5)*40,y:g.y+(rand()-.5)*40,r:5+rand()*8,life:.5});
  el.querySelector('#crusher-time').textContent=Math.ceil(g.t);el.querySelector('#crusher-score').textContent=g.score;el.querySelector('#crusher-count').textContent=g.count;el.querySelector('#crusher-speed').textContent=Math.round(Math.abs(g.v)*.7);
  draw();if(g.t<=0){end();return;}g.raf=requestAnimationFrame(tick);
 }
 g.raf=requestAnimationFrame(tick);
}
function raceAudioEffect(g,type){
  const a=g?.engineAudio;if(!a||a.ctx.state==='closed')return;
  const c=a.ctx,now=c.currentTime;
  const osc=(wave,freq)=>{const o=c.createOscillator();o.type=wave;o.frequency.setValueAtTime(freq,now);return o;};
  const gain=(value)=>{const n=c.createGain();n.gain.setValueAtTime(value,now);return n;};
  const noise=(duration,filterType,frequency,q=0.7)=>{
    const frames=Math.max(1,Math.floor(c.sampleRate*duration)),buffer=c.createBuffer(1,frames,c.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<frames;i++)data[i]=(Math.random()*2-1)*(1-i/frames);
    const src=c.createBufferSource();src.buffer=buffer;
    const filter=c.createBiquadFilter();filter.type=filterType;filter.frequency.setValueAtTime(frequency,now);filter.Q.value=q;
    src.connect(filter);return {src,node:filter};
  };
  if(type==='start'){
    const o=osc('sawtooth',48),f=c.createBiquadFilter(),v=gain(.0001);
    f.type='lowpass';f.frequency.setValueAtTime(520,now);
    o.frequency.exponentialRampToValueAtTime(92,now+.22);o.frequency.exponentialRampToValueAtTime(58,now+.62);
    v.gain.exponentialRampToValueAtTime(.22,now+.07);v.gain.exponentialRampToValueAtTime(.0001,now+.78);
    o.connect(f);f.connect(v);v.connect(a.master);o.start(now);o.stop(now+.82);
    const n=noise(.48,'lowpass',420),ng=gain(.0001);
    n.node.connect(ng);ng.gain.exponentialRampToValueAtTime(.12,now+.06);ng.gain.exponentialRampToValueAtTime(.0001,now+.5);ng.connect(a.master);n.src.start(now);n.src.stop(now+.5);
  }else if(type==='crash'){
    const n=noise(.34,'lowpass',1150,1.1),ng=gain(.0001);
    n.node.connect(ng);ng.gain.exponentialRampToValueAtTime(.42,now+.012);ng.gain.exponentialRampToValueAtTime(.0001,now+.34);ng.connect(a.master);n.src.start(now);n.src.stop(now+.35);
    const metal=noise(.24,'highpass',2100,1.4),mg=gain(.0001);
    metal.node.connect(mg);mg.gain.exponentialRampToValueAtTime(.18,now+.018);mg.gain.exponentialRampToValueAtTime(.0001,now+.25);mg.connect(a.master);metal.src.start(now);metal.src.stop(now+.26);
    const hit=osc('sine',118),hg=gain(.0001);hit.frequency.exponentialRampToValueAtTime(48,now+.22);hg.gain.exponentialRampToValueAtTime(.3,now+.008);hg.gain.exponentialRampToValueAtTime(.0001,now+.25);hit.connect(hg);hg.connect(a.master);hit.start(now);hit.stop(now+.26);
  }else if(type==='nitro'){
    const o=osc('sawtooth',92),f=c.createBiquadFilter(),v=gain(.0001);
    f.type='bandpass';f.frequency.setValueAtTime(720,now);f.Q.value=.55;
    o.frequency.exponentialRampToValueAtTime(245,now+.32);o.frequency.exponentialRampToValueAtTime(165,now+.85);
    v.gain.exponentialRampToValueAtTime(.2,now+.08);v.gain.setTargetAtTime(.0001,now+.55,.16);
    o.connect(f);f.connect(v);v.connect(a.master);o.start(now);o.stop(now+1.15);
    const n=noise(.9,'bandpass',980,.5),ng=gain(.0001);n.node.connect(ng);ng.gain.exponentialRampToValueAtTime(.16,now+.1);ng.gain.exponentialRampToValueAtTime(.0001,now+.9);ng.connect(a.master);n.src.start(now);n.src.stop(now+.92);
  }
}
function raceAudioStart(g){
  if(!g)return;
  const AudioCtor=window.AudioContext||window.webkitAudioContext;if(!AudioCtor)return;
  if(g.engineAudio){if(g.engineAudio.ctx.state==='suspended')g.engineAudio.ctx.resume().catch(()=>{});return;}
  try{
    const ctx=new AudioCtor(),master=ctx.createGain();master.gain.value=.62;master.connect(ctx.destination);
    const engine=ctx.createOscillator(),harmonic=ctx.createOscillator(),bass=ctx.createOscillator();
    const engineFilter=ctx.createBiquadFilter(),engineGain=ctx.createGain(),harmonicGain=ctx.createGain(),bassGain=ctx.createGain();
    engine.type='sawtooth';harmonic.type='triangle';bass.type='sine';
    engine.frequency.value=48;harmonic.frequency.value=96;bass.frequency.value=24;
    engineFilter.type='lowpass';engineFilter.frequency.value=560;engineFilter.Q.value=.8;
    engineGain.gain.value=.22;harmonicGain.gain.value=.055;bassGain.gain.value=.12;
    engine.connect(engineFilter);engineFilter.connect(engineGain);engineGain.connect(master);
    harmonic.connect(harmonicGain);harmonicGain.connect(master);bass.connect(bassGain);bassGain.connect(master);
    const road=ctx.createBufferSource(),roadFilter=ctx.createBiquadFilter(),roadGain=ctx.createGain();
    const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*.32;
    road.buffer=buffer;road.loop=true;roadFilter.type='lowpass';roadFilter.frequency.value=380;roadGain.gain.value=.012;
    road.connect(roadFilter);roadFilter.connect(roadGain);roadGain.connect(master);
    engine.start();harmonic.start();bass.start();road.start();
    g.engineAudio={ctx,master,engine,harmonic,bass,road,engineFilter,engineGain,harmonicGain,bassGain,roadFilter,roadGain};
    ctx.resume().catch(()=>{});
    raceAudioEffect(g,'start');
  }catch(error){console.warn('Звук гонок:',error);}
}
function raceAudioUpdate(g){
  const a=g?.engineAudio;if(!a)return;
  if(a.ctx.state==='suspended')return;
  const now=a.ctx.currentTime,speed=Math.min(1,Math.abs(g.speed||0)/560),turbo=now*1000<(g.turboUntil||0);
  const wobble=Math.sin(now*2.35)*1.65+Math.sin(now*4.9+1.2)*.72+Math.sin(now*7.1+.4)*.28;
  const pulse=1+Math.sin(now*2.05+.6)*.035+Math.sin(now*3.8)*.018;
  const rpm=38+speed*58+(g.accelerating?13:0)+(turbo?20:0)+wobble;
  a.engine.frequency.setTargetAtTime(rpm,now,.12);
  a.harmonic.frequency.setTargetAtTime(rpm*2.02+wobble*.35,now,.13);
  a.bass.frequency.setTargetAtTime(rpm*.5,now,.15);
  a.engineGain.gain.setTargetAtTime((.15+speed*.11+(g.accelerating?.035:0))*pulse,now,.16);
  a.harmonicGain.gain.setTargetAtTime((.035+speed*.035)*pulse,now,.18);
  a.bassGain.gain.setTargetAtTime(.09+speed*.04+Math.sin(now*1.7)*.003,now,.2);
  a.engineFilter.frequency.setTargetAtTime(390+speed*820+(turbo?280:0)+wobble*5,now,.17);
  a.roadFilter.frequency.setTargetAtTime(260+speed*1100+Math.sin(now*1.25)*18,now,.2);
  a.roadGain.gain.setTargetAtTime((.008+speed*.075)*(1+Math.sin(now*2.6)*.045),now,.2);
}
function raceAudioStop(g){
  if(!g?.engineAudio)return;
  const a=g.engineAudio;g.engineAudio=null;
  try{
    const now=a.ctx.currentTime;a.master.gain.cancelScheduledValues(now);
    a.master.gain.setTargetAtTime(.0001,now,.055);
    [a.engine,a.harmonic,a.bass,a.road].forEach(node=>{try{node.stop(now+.28);}catch(_){}});
    setTimeout(()=>{try{a.ctx.close();}catch(_){}},420);
  }catch(_){}
}

function racePointAt(track,distance){
  const d=((distance%track.length)+track.length)%track.length,pts=track.points;
  let lo=0,hi=pts.length-1;
  while(lo<hi){const mid=(lo+hi+1)>>1;if(pts[mid].distance<=d)lo=mid;else hi=mid-1;}
  const p=pts[lo],n=pts[(lo+1)%pts.length],t=p.length?((d-p.distance)/p.length):0;
  const tx=p.tx,ty=p.ty;
  return {x:p.x+(n.x-p.x)*t,y:p.y+(n.y-p.y)*t,tx,ty,nx:-ty,ny:tx};
}
function openRaceGame(gameId){
  const state=raceChallengeStates.get(String(gameId));if(!state||!myProfile)return;
  if(state.results[String(myProfile.id)]){showOnetToast('Гонки','Ты уже проехал эту трассу.');return;}
  closeRaceGame();
  const overlay=document.createElement('div');overlay.id='onet-race-overlay';overlay.className='onet-race-overlay';
  overlay.innerHTML='<div class="onet-race-shell"><header class="onet-race-top"><button type="button" class="onet-race-close" aria-label="Закрыть">×</button><div><strong>🏎️ Гонки</strong><small>Свободная трасса · вид сверху</small></div><span class="race-score-pill" id="race-score">0 очков</span></header><div class="race-progress"><div id="race-progress-fill"></div></div><div class="race-track-wrap"><canvas id="race-canvas" width="360" height="560"></canvas><div class="race-hud"><span>СКОРОСТЬ<b id="race-speed">0</b></span><span>ДРИФТ<b id="race-drift">0 м</b></span><span>ВРЕМЯ<b id="race-time">0:00</b></span></div></div><div class="race-controls"><div class="race-pedals"><button id="race-gas" class="race-pedal race-gas" type="button"><span>↑</span><small>ГАЗ</small></button><button id="race-brake" class="race-pedal race-brake" type="button"><span>↓</span><small>ТОРМОЗ / НАЗАД</small></button></div><div class="race-wheel-area"><div id="race-wheel" class="race-wheel" role="slider" aria-label="Руль" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0" tabindex="0"><div class="race-wheel-inner"><i></i><i></i><i></i><b></b></div></div><small>РУЛЬ</small></div></div><div class="race-hint" id="race-hint">Газ — вперёд. Тормоз — замедление, после остановки движение назад. На трассе нет других машин.</div><button type="button" class="race-finish-button" id="race-finish-button" hidden>Сохранить результат</button></div>';
  document.body.appendChild(overlay);
  const startPoint=racePointAt(state.track||raceTrack(Number(state.trackSeed)||1),0);
  const track=state.track||raceTrack(Number(state.trackSeed)||1);
  const raceCheckpoints=Array.from({length:12},(_,i)=>racePointAt(track,track.length*(i+1)/12));
  const hazardRnd=raceRandom((Number(state.trackSeed)||1)^0x5f3759df);
  const oilPuddles=Array.from({length:9},(_,i)=>{const d=track.length*(.055+i*.098+hazardRnd()*.025),p=racePointAt(track,d),lane=(hazardRnd()-.5)*118;return {...p,distance:d,x:p.x+p.nx*lane,y:p.y+p.ny*lane,hit:false,length:104+hazardRnd()*28,width:28+hazardRnd()*7};});
  const turboPads=Array.from({length:7},(_,i)=>{const d=track.length*(.09+i*.13+hazardRnd()*.025),p=racePointAt(track,d),lane=(hazardRnd()-.5)*95;return {...p,distance:d,lane,x:p.x+p.nx*lane,y:p.y+p.ny*lane,used:false,r:28};});
  const aiCars=[];
  const g=activeRaceGame={gameId:String(gameId),trackSeed:Number(state.trackSeed)||1,track,overlay,canvas:overlay.querySelector('canvas'),
    worldX:startPoint.x,worldY:startPoint.y,heading:Math.atan2(startPoint.tx,-startPoint.ty),speed:0,steer:0,steeringTarget:0,
    drift:0,points:0,startedAt:Date.now(),lastAt:Date.now(),crashUntil:0,crashes:0,finished:false,raf:0,
    wheelPointer:null,accelerating:false,braking:false,collisionCooldown:0,travel:0,lapDistance:0,
    raceCheckpoints,checkpointIndex:0,finishCrossed:false,oilPuddles,turboPads,aiCars,turboUntil:0,oilCooldown:0,smoke:[],sparks:[],particles:[],engineAudio:null};
  const close=()=>closeRaceGame();
  const closeButton=overlay.querySelector('.onet-race-close');
  closeButton.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();close();});
  closeButton.addEventListener('pointerup',e=>{e.preventDefault();e.stopPropagation();close();});
  closeButton.onclick=close;
  overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
  const hold=(button,key)=>{
    button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture?.(e.pointerId);g[key]=true;if(key==='accelerating')raceAudioStart(g);});
    ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>button.addEventListener(ev,()=>g[key]=false));
  };
  hold(overlay.querySelector('#race-gas'),'accelerating');hold(overlay.querySelector('#race-brake'),'braking');
  const wheel=overlay.querySelector('#race-wheel');
  let wheelCenter=0;
  const setWheel=value=>{g.steeringTarget=Math.max(-1,Math.min(1,value));wheel.style.transform='rotate('+(g.steeringTarget*112)+'deg)';wheel.setAttribute('aria-valuenow',String(Math.round(g.steeringTarget*100)));};
  wheel.addEventListener('pointerdown',e=>{e.preventDefault();wheel.setPointerCapture?.(e.pointerId);const r=wheel.getBoundingClientRect();wheelCenter=Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2));});
  wheel.addEventListener('pointermove',e=>{if(!wheel.hasPointerCapture?.(e.pointerId))return;const r=wheel.getBoundingClientRect();const angle=Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2));let delta=angle-wheelCenter;while(delta>Math.PI)delta-=Math.PI*2;while(delta< -Math.PI)delta+=Math.PI*2;setWheel(delta/2.35);});
  const releaseWheel=()=>setWheel(0);
  ['pointerup','pointercancel','lostpointercapture'].forEach(ev=>wheel.addEventListener(ev,releaseWheel));
  wheel.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();setWheel(-.55);}else if(e.key==='ArrowRight'){e.preventDefault();setWheel(.55);}else if(e.key==='Home'){e.preventDefault();setWheel(0);}});
  wheel.addEventListener('keyup',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight')setWheel(0);});
  const desktopRace=window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if(desktopRace) overlay.querySelector('#race-hint').textContent='Клавиши: Ц — вперёд · Ф / В — поворот · Ы — тормоз / назад. Других машин нет.';
  const raceKeyDown=e=>{
    if(!overlay.isConnected||e.altKey||e.ctrlKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||''))return;
    if(e.code==='KeyW'||e.code==='KeyS'||e.code==='KeyA'||e.code==='KeyD'){
      e.preventDefault();
      if(e.code==='KeyW'){g.accelerating=true;raceAudioStart(g);}
      if(e.code==='KeyS')g.braking=true;
      if(e.code==='KeyA')setWheel(-.72);
      if(e.code==='KeyD')setWheel(.72);
    }
  };
  const raceKeyUp=e=>{
    if(e.code==='KeyW')g.accelerating=false;
    if(e.code==='KeyS')g.braking=false;
    if(e.code==='KeyA'&&g.steeringTarget<0)setWheel(0);
    if(e.code==='KeyD'&&g.steeringTarget>0)setWheel(0);
  };
  const raceBlur=()=>{g.accelerating=false;g.braking=false;setWheel(0);};
  window.addEventListener('keydown',raceKeyDown);
  window.addEventListener('keyup',raceKeyUp);
  window.addEventListener('blur',raceBlur);
  g.keyboardCleanup=()=>{window.removeEventListener('keydown',raceKeyDown);window.removeEventListener('keyup',raceKeyUp);window.removeEventListener('blur',raceBlur);};
  raceAnimate();
}
function closeRaceGame(){
  const g=activeRaceGame;if(!g)return;
  g.finished=true;if(g.raf)cancelAnimationFrame(g.raf);
  raceAudioStop(g);
  g.keyboardCleanup?.();
  const overlay=g.overlay;activeRaceGame=null;
  if(overlay?.isConnected)overlay.remove();
}
function raceNearestTrack(track,x,y){
  let best=null,bestD=Infinity;
  for(let i=0;i<track.points.length;i+=2){
    const p=track.points[i],dx=x-p.x,dy=y-p.y,d=dx*dx+dy*dy;
    if(d<bestD)bestD=d,best=p;
  }
  return {point:best,distance:Math.sqrt(bestD),index:track.points.indexOf(best),trackDistance:best?.distance||0};
}
function raceWrapDelta(a,b,length){
  let d=a-b;
  if(d>length/2)d-=length;
  if(d< -length/2)d+=length;
  return d;
}
function updateRaceAI(g,dt,now) { /* Соперники и столкновения с ними отключены. */ }
function raceSpawnParticle(list,x,y,vx,vy,life,size){
  list.push({x,y,vx,vy,life,maxLife:life,size});
}
function raceTrackPath(ctx,track){
  const pts=track&&track.points;if(!pts||!pts.length)return;
  ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);
  ctx.closePath();
}
function raceOffsetPath(ctx,track,offset){
  const pts=track&&track.points;if(!pts||!pts.length)return;
  ctx.beginPath();
  for(let i=0;i<pts.length;i++){
    const p=pts[i],nx=-(p.ty||0),ny=(p.tx||0);
    const x=p.x+nx*offset,y=p.y+ny*offset;
    if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  ctx.closePath();
}
function drawRace(){
  const g=activeRaceGame;if(!g)return;
  const ctx=g.canvas.getContext('2d'),w=360,h=560,scale=.52;
  ctx.clearRect(0,0,w,h);
  // Камера только следует за координатами автомобиля. Она не вращается:
  // машина может смотреть в любую сторону, в том числе ехать задним ходом.
  ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,scale);ctx.rotate(-g.heading);ctx.translate(-g.worldX,-g.worldY);
  // Keep the original green grass background; only decorative trees/plants are removed.
  ctx.fillStyle='#648d4c';ctx.fillRect(-14000,-14000,28000,28000);
  raceTrackPath(ctx,g.track);ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#4b633e';ctx.lineWidth=320;ctx.stroke();
  raceTrackPath(ctx,g.track);ctx.strokeStyle='#202326';ctx.lineWidth=280;ctx.stroke();
  raceTrackPath(ctx,g.track);ctx.strokeStyle='#777b7b';ctx.lineWidth=280;ctx.stroke();
  for(const side of [-1,1]){
    raceOffsetPath(ctx,g.track,side*140);ctx.setLineDash([]);ctx.strokeStyle='#f4f0e5';ctx.lineWidth=15;ctx.stroke();
    raceOffsetPath(ctx,g.track,side*140);ctx.setLineDash([28,23]);ctx.lineDashOffset=-g.travel*.45;ctx.strokeStyle='#d33d37';ctx.lineWidth=15;ctx.stroke();
  }
  ctx.setLineDash([]);
  const pts=g.track.points;
  for(let i=0;i<pts.length;i+=7){const p=pts[i],nx=-p.ty,ny=p.tx;for(const side of [-1,1]){
    const x=p.x+nx*side*170,y=p.y+ny*side*170;ctx.fillStyle='#151719';ctx.beginPath();ctx.arc(x,y,13,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#92999a';ctx.lineWidth=4;ctx.stroke();ctx.fillStyle='#34393b';ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
  }}
  // Несколько отдельных трибун: широкие серые секции с болельщиками по краям трассы.
  const shirtPalette=['#e84b4b','#f2c230','#287fc7','#f4f1e8','#39a66b','#9b63c9','#f08a32','#e45ca7','#32b9b2','#5966d8','#a6c83b','#8b5a3c'];
  const standSegments=[
    {start:.07,end:.16,side:1},
    {start:.34,end:.43,side:-1},
    {start:.63,end:.72,side:1},
    {start:.86,end:.95,side:-1}
  ];
  for(const segment of standSegments){
    const standPoint=(p,offset)=>({x:p.x-p.ty*segment.side*offset,y:p.y+p.tx*segment.side*offset});
    for(let tier=0;tier<4;tier++){
      const offset=200+tier*34;
      ctx.beginPath();let started=false;
      for(let i=0;i<pts.length;i++){
        const progress=i/pts.length;if(progress<segment.start||progress>segment.end)continue;
        const q=standPoint(pts[i],offset);
        if(!started){ctx.moveTo(q.x,q.y);started=true;}else ctx.lineTo(q.x,q.y);
      }
      ctx.lineCap='butt';ctx.lineJoin='round';
      ctx.strokeStyle='#555e63';ctx.lineWidth=40;ctx.stroke();
      ctx.strokeStyle='#9da6aa';ctx.lineWidth=32;ctx.stroke();
      ctx.strokeStyle='#c1c7c9';ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle='#424a4e';ctx.lineWidth=5;ctx.beginPath();let railStarted=false;
      for(let i=0;i<pts.length;i++){
        const progress=i/pts.length;if(progress<segment.start||progress>segment.end)continue;
        const q=standPoint(pts[i],offset+18);
        if(!railStarted){ctx.moveTo(q.x,q.y);railStarted=true;}else ctx.lineTo(q.x,q.y);
      }
      ctx.stroke();
    }
    // Болельщики в разноцветных футболках машут руками.
    for(let i=0;i<pts.length;i+=3){
      const progress=i/pts.length;if(progress<segment.start||progress>segment.end)continue;
      const p=pts[i],angle=Math.atan2(p.ty,-p.tx);
      for(let row=0;row<4;row++){
        const q=standPoint(p,215+row*34);
        const seed=(i*73856093)^(row*19349663)^(segment.side*83492791);
        const shirt=shirtPalette[Math.abs(seed)%shirtPalette.length];
        const sway=Math.sin(g.travel*.035+i*.71+row*1.9)*2;
        ctx.save();ctx.translate(q.x,q.y);ctx.rotate(angle);
        ctx.fillStyle='rgba(0,0,0,.24)';ctx.beginPath();ctx.ellipse(0,8,8,3,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=shirt;ctx.beginPath();ctx.roundRect(-6,-1+sway,12,15,4);ctx.fill();
        ctx.fillStyle='#efc49b';ctx.beginPath();ctx.arc(0,-8+sway,6,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#30343a';ctx.beginPath();ctx.arc(0,-10+sway,6,Math.PI,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#efc49b';ctx.lineWidth=3;ctx.lineCap='round';
        const wave=Math.sin(g.travel*.06+i+row*2)*4;
        ctx.beginPath();ctx.moveTo(-4,2+sway);ctx.lineTo(-10,-6+wave+sway);ctx.moveTo(4,2+sway);ctx.lineTo(10,-7-wave+sway);ctx.stroke();
        ctx.restore();
      }
    }
  }
  const start=g.track.points[0];ctx.save();ctx.translate(start.x,start.y);ctx.rotate(Math.atan2(start.ty,start.tx));
  for(let i=0;i<16;i++){ctx.fillStyle=i%2?'#fff':'#202326';ctx.fillRect(-13,-140+i*17.5,26,17.5);}ctx.restore();
  for(const puddle of g.oilPuddles){
    ctx.save();ctx.translate(puddle.x,puddle.y);ctx.rotate(Math.atan2(puddle.ty,puddle.tx));ctx.fillStyle='rgba(8,12,15,.92)';ctx.beginPath();ctx.ellipse(0,0,puddle.length,puddle.width,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(105,135,150,.7)';ctx.lineWidth=4;ctx.stroke();ctx.restore();
  }
  for(const pad of g.turboPads){if(pad.used)continue;const pulse=.88+Math.sin(g.travel*.045+pad.distance)*.12;ctx.save();ctx.translate(pad.x,pad.y);ctx.shadowColor='#ff9d24';ctx.shadowBlur=24;ctx.strokeStyle='#ffb52e';ctx.lineWidth=9*pulse;ctx.beginPath();ctx.arc(0,0,pad.r,0,Math.PI*2);ctx.stroke();ctx.shadowBlur=0;ctx.fillStyle='#fff0a1';ctx.font='bold 25px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('»',0,1);ctx.restore();}
  // Smoke and sparks trail behind damaged car
  for(const list of [g.smoke,g.sparks])for(const p of list){
    ctx.globalAlpha=Math.max(0,p.life/p.maxLife);
    if(list===g.smoke){ctx.fillStyle=p.color||'#777';ctx.beginPath();ctx.arc(p.x,p.y,p.size*(1+(1-p.life/p.maxLife)*1.5),0,Math.PI*2);ctx.fill();}
    else{
      const rotation=(p.maxLife-p.life)*7+(p.vx*.004);
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(rotation);
      ctx.fillStyle='#ffd45c';ctx.strokeStyle='#fff4bd';ctx.lineWidth=2;
      ctx.beginPath();
      for(let k=0;k<10;k++){const radius=k%2===0?p.size*2.15:p.size*.72;const angle=-Math.PI/2+k*Math.PI/5;const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius;if(k===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
    }
  }ctx.globalAlpha=1;
  // Nitro exhaust flame trails behind the player's car.
  if(g.turboUntil>Date.now()&&!g.exploded){
    const flicker=.78+Math.random()*.42;
    ctx.save();ctx.translate(g.worldX,g.worldY);ctx.rotate(g.heading);
    for(const side of [-1,1]){
      const x=side*13;
      const flame=ctx.createLinearGradient(x,48,x,112*flicker);
      flame.addColorStop(0,'rgba(255,245,145,.98)');flame.addColorStop(.35,'rgba(255,142,35,.95)');flame.addColorStop(1,'rgba(255,55,18,0)');
      ctx.fillStyle=flame;ctx.beginPath();ctx.moveTo(x-7,48);ctx.quadraticCurveTo(x-12,76,x,112*flicker);ctx.quadraticCurveTo(x+12,76,x+7,48);ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }
  // Car body blinks during impact recovery.
  ctx.save();ctx.translate(g.worldX,g.worldY);ctx.rotate(g.heading);
  if(g.crashUntil>Date.now()&&Math.floor(Date.now()/85)%2===0)ctx.globalAlpha=.18;
  if(g.exploded){
    ctx.fillStyle='#292321';ctx.beginPath();ctx.ellipse(0,0,40,65,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ff8a24';ctx.beginPath();ctx.arc(-5,-4,30,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ffd45c';ctx.beginPath();ctx.arc(4,-9,17,0,Math.PI*2);ctx.fill();
  }else{
    ctx.fillStyle='rgba(0,0,0,.34)';ctx.beginPath();ctx.ellipse(0,9,38,61,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#101317';ctx.beginPath();ctx.roundRect(-36,-43,13,31,5);ctx.roundRect(23,-43,13,31,5);ctx.roundRect(-36,18,13,31,5);ctx.roundRect(23,18,13,31,5);ctx.fill();
    ctx.fillStyle='#66717a';ctx.fillRect(-34,-36,3,17);ctx.fillRect(31,-36,3,17);ctx.fillRect(-34,25,3,17);ctx.fillRect(31,25,3,17);
    ctx.fillStyle='#171b20';ctx.fillRect(-25,-59,50,7);ctx.fillRect(-29,-54,58,4);
    const body=ctx.createLinearGradient(-31,0,31,0);body.addColorStop(0,'#76101b');body.addColorStop(.18,'#d72c39');body.addColorStop(.48,'#ff6268');body.addColorStop(.78,'#d52b38');body.addColorStop(1,'#72101a');
    ctx.fillStyle=body;ctx.beginPath();ctx.moveTo(-17,-62);ctx.quadraticCurveTo(-29,-56,-31,-30);ctx.lineTo(-29,30);ctx.quadraticCurveTo(-27,55,-15,62);ctx.quadraticCurveTo(0,67,15,62);ctx.quadraticCurveTo(27,55,29,30);ctx.lineTo(31,-30);ctx.quadraticCurveTo(29,-56,17,-62);ctx.quadraticCurveTo(0,-68,-17,-62);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#ff9da1';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-20,-47);ctx.quadraticCurveTo(-25,-5,-20,42);ctx.stroke();ctx.beginPath();ctx.moveTo(20,-47);ctx.quadraticCurveTo(25,-5,20,42);ctx.stroke();
    ctx.fillStyle='#102b3b';ctx.beginPath();ctx.moveTo(-18,-35);ctx.quadraticCurveTo(-16,-47,0,-49);ctx.quadraticCurveTo(16,-47,18,-35);ctx.lineTo(15,-9);ctx.quadraticCurveTo(0,-3,-15,-9);ctx.closePath();ctx.fill();
    const glass=ctx.createLinearGradient(-15,-45,15,-8);glass.addColorStop(0,'#9be5ff');glass.addColorStop(.4,'#31566c');glass.addColorStop(1,'#132b3a');ctx.fillStyle=glass;ctx.fill();
    ctx.strokeStyle='#9cc5d5';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(0,-47);ctx.lineTo(0,-7);ctx.stroke();
    ctx.fillStyle='#173344';ctx.beginPath();ctx.moveTo(-15,8);ctx.lineTo(15,8);ctx.lineTo(19,34);ctx.quadraticCurveTo(0,45,-19,34);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffe9ae';ctx.shadowColor='#fff0b0';ctx.shadowBlur=10;ctx.beginPath();ctx.roundRect(-23,-57,12,5,2);ctx.roundRect(11,-57,12,5,2);ctx.fill();ctx.shadowBlur=0;
    ctx.fillStyle='#ff263e';ctx.shadowColor='#ff253d';ctx.shadowBlur=8;ctx.fillRect(-22,53,13,5);ctx.fillRect(9,53,13,5);ctx.shadowBlur=0;ctx.fillStyle='#d5dce1';ctx.fillRect(-8,57,16,3);
  }
  ctx.restore();ctx.restore();
}
async function finishRaceGame(gameOver=false){
  const g=activeRaceGame;if(!g||g.resultSaved)return;
  g.finished=true;g.resultSaved=true;if(g.raf)cancelAnimationFrame(g.raf);raceAudioStop(g);
  const seconds=Math.max(1,Math.round((Date.now()-g.startedAt)/1000));
  const points=Math.max(0,Math.round(g.points+g.drift*1.8-Math.max(0,seconds-45)*2-g.crashes*100));
  const result={points,seconds,drift:Math.round(g.drift),crashes:g.crashes,gameOver:!!gameOver};
  const gameId=g.gameId,state=raceChallengeStates.get(gameId);
  g.overlay.querySelector('#race-hint').textContent=gameOver?'Машина уничтожена. Заезд окончен — итоговый счёт сохранён.':'Финиш! Результат: '+points+' очков';
  const button=g.overlay.querySelector('#race-finish-button');button.hidden=false;
  button.textContent='Сохранить результат';
  button.onclick=async()=>{
    button.disabled=true;button.textContent='Сохраняем…';
    try{await sendRaceEvent({type:'result',gameId,playerId:String(myProfile.id),result});void saveGameBest('race',points);if(state){state.results[String(myProfile.id)]=result;renderRaceChallenge(state);}showOnetToast(gameOver?'Игра окончена':'Заезд завершён','Твой результат: '+points+' очков.');closeRaceGame();}
    catch(error){button.disabled=false;button.textContent='Повторить сохранение';console.error('Сохранение результата гонки:',error);showOnetToast('Не удалось сохранить результат',error.message||'Попробуй ещё раз.');}
  };
}
function raceAnimate(){
  const g=activeRaceGame;if(!g||g.finished)return;
  const now=Date.now(),dt=Math.min(.035,(now-g.lastAt)/1000);g.lastAt=now;raceAudioUpdate(g);
  const recovering=now<g.crashUntil;
  const turboActive=now<g.turboUntil;
  if(!recovering&&!g.exploded){
    // Acceleration forward, brake to stop and then reverse.
    if(g.accelerating)g.speed=Math.min(560,g.speed+390*dt);
    else if(!g.braking)g.speed*=Math.max(0,1-dt*.42);
    if(g.braking){if(g.speed>0)g.speed=Math.max(-145,g.speed-390*dt);else g.speed=Math.max(-145,g.speed-115*dt);}
    g.steer+=(g.steeringTarget-g.steer)*Math.min(1,dt*10);
    const direction=g.speed>=0?1:-1;
    if(Math.abs(g.speed)>2){
      const turnRate=1.9*g.steer*(.42+Math.min(1,Math.abs(g.speed)/210))*direction;
      g.heading+=turnRate*dt;
      const effectiveSpeed=g.speed*(turboActive?2:1);
      const vx=Math.sin(g.heading)*effectiveSpeed,vy=-Math.cos(g.heading)*effectiveSpeed;
      g.worldX+=vx*dt;g.worldY+=vy*dt;g.travel+=Math.abs(effectiveSpeed)*dt;
      if(Math.abs(g.steer)>.42&&Math.abs(g.speed)>125){g.drift+=Math.abs(g.steer)*Math.abs(g.speed)*dt*.012;g.points+=Math.abs(g.steer)*Math.abs(g.speed)*dt*.055;}
      g.points+=Math.max(0,g.speed)*dt*.045;
    }
    const nearest=raceNearestTrack(g.track,g.worldX,g.worldY);
    // Прохождение фиксированных контрольных точек строго по порядку.
    // Нельзя завершить круг, просто накрутив дистанцию или катаясь рядом с частью трассы.
    const checkpoint=g.raceCheckpoints[g.checkpointIndex];
    if(checkpoint&&g.speed>8){
      const checkpointDistance=Math.hypot(g.worldX-checkpoint.x,g.worldY-checkpoint.y);
      const forwardX=Math.sin(g.heading),forwardY=-Math.cos(g.heading);
      const alignedForward=forwardX*checkpoint.tx+forwardY*checkpoint.ty>-.12;
      if(checkpointDistance<190&&alignedForward){
        g.checkpointIndex++;
        g.lapDistance=g.track.length*(g.checkpointIndex/g.raceCheckpoints.length);
        if(g.checkpointIndex>=g.raceCheckpoints.length)g.finishCrossed=true;
      }
    }
    if(nearest.distance>132&&Math.abs(g.speed)>45&&now>g.collisionCooldown){
      raceAudioEffect(g,'crash');
      g.crashes++;g.speed=0;g.collisionCooldown=now+900;g.crashUntil=now+420;
      g.points=Math.max(0,g.points-35);
      const p=nearest.point;
      // Respawn exactly on the road centre, facing along the track.
      g.worldX=p.x;g.worldY=p.y;g.heading=Math.atan2(p.tx,-p.ty);
      g.overlay.querySelector('#race-hint').textContent='Искры! Машина вернулась на дорогу — продолжай гонку.';
      // A curb impact creates sparks only: no smoke, fire, explosion or lost attempts.
      for(let i=0;i<22;i++)raceSpawnParticle(g.sparks,g.worldX+(Math.random()-.5)*34,g.worldY+(Math.random()-.5)*38,Math.random()*220-110,Math.random()*-190-20,.32+Math.random()*.28,2+Math.random()*3);
    }
  }
  for(const p of [...g.smoke,...g.sparks]){p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;}
  g.smoke=g.smoke.filter(p=>p.life>0);g.sparks=g.sparks.filter(p=>p.life>0);
  updateRaceAI(g,dt,now);
  for(const puddle of g.oilPuddles){
    const pdx=g.worldX-puddle.x,pdy=g.worldY-puddle.y;
    const along=pdx*puddle.tx+pdy*puddle.ty,across=pdx*puddle.nx+pdy*puddle.ny;
    if(Math.abs(along)<puddle.length+24&&Math.abs(across)<puddle.width+22&&now>g.oilCooldown){
      g.speed*=.48;g.oilCooldown=now+1800;puddle.hit=true;
      g.overlay.querySelector('#race-hint').textContent='Масляная лужа! Машина скользит и замедляется.';
    }
  }
  for(const pad of g.turboPads){
    if(!pad.used&&Math.hypot(g.worldX-pad.x,g.worldY-pad.y)<pad.r+26){
      pad.used=true;g.turboUntil=now+2600;raceAudioEffect(g,'nitro');g.overlay.querySelector('#race-hint').textContent='ТУРБО ×2! Ускорение на пару секунд!';
    }
  }
  const speed=Math.round(Math.abs(g.speed)/2);
  g.overlay.querySelector('#race-speed').textContent=(g.speed<0?'−':'')+speed;
  g.overlay.querySelector('#race-drift').textContent=Math.round(g.drift)+' м';
  g.overlay.querySelector('#race-time').textContent=golfFormatSeconds(Math.floor((now-g.startedAt)/1000));
  g.overlay.querySelector('#race-score').textContent=Math.round(g.points)+' очков';
  const lapProgress=Math.min(1,g.lapDistance/Math.max(1,g.track.length));
  g.overlay.querySelector('#race-progress-fill').style.width=(lapProgress*100)+'%';
  drawRace();
  if(g.finishCrossed){finishRaceGame(false);return;}
  g.raf=requestAnimationFrame(raceAnimate);
}


/* ===== Кликер по жолтой: одиночный 60-секундный раунд ===== */
let yellowClickerState=null,yellowClickerAudio=null;
const yellowClickerReactions=['АУ!','ОЙ!','ЭЙ!','АЙ!','УПС!','ОХ!','НЕЕЕТ!','ОЙ-ОЙ!'];
function openYellowClicker(gameId){const overlay=document.getElementById('onet-yellow-clicker');if(!overlay)return;resetYellowClicker();yellowClickerState.gameId=gameId||null;overlay.classList.add('show');overlay.setAttribute('aria-hidden','false');}
function closeYellowClicker(){if('speechSynthesis' in window)window.speechSynthesis.cancel();const overlay=document.getElementById('onet-yellow-clicker');if(yellowClickerState?.timer)clearInterval(yellowClickerState.timer);if(yellowClickerState?.closeTimer)clearTimeout(yellowClickerState.closeTimer);yellowClickerState=null;overlay?.classList.remove('show');overlay?.setAttribute('aria-hidden','true');}
function resetYellowClicker(){if(yellowClickerState?.timer)clearInterval(yellowClickerState.timer);yellowClickerState={score:0,remaining:60,started:false,finished:false,timer:null,closeTimer:null};const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};let previous=0,best=0;try{previous=Number(localStorage.getItem('onet_yellow_clicker_last')||0);best=Number(localStorage.getItem('onet_yellow_clicker_best')||0);}catch(e){}set('yellow-clicker-score','0');set('yellow-clicker-timer','60');set('yellow-clicker-reaction','ЖМИ НА ПЕРСОНАЖА!');set('yellow-clicker-hint',previous?'Прошлый результат: '+previous+' · Рекорд: '+best+'. Первое нажатие запускает таймер.':'Первое нажатие запускает таймер. Каждое нажатие = 1 очко.');const face=document.getElementById('yellow-clicker-face');if(face)face.className='yellow-clicker-head emotion-neutral';document.getElementById('yellow-clicker-start')?.removeAttribute('hidden');document.getElementById('yellow-clicker-again')?.setAttribute('hidden','');const t=document.getElementById('yellow-clicker-hit');if(t){t.disabled=false;t.classList.remove('is-hit','is-finished');}}
function startYellowClicker(){if(!yellowClickerState||yellowClickerState.finished||yellowClickerState.started)return;yellowClickerState.started=true;document.getElementById('yellow-clicker-start')?.setAttribute('hidden','');document.getElementById('yellow-clicker-hint').textContent='ПОЕХАЛИ! Нажимай как можно быстрее!';yellowClickerState.timer=setInterval(()=>{if(!yellowClickerState)return;yellowClickerState.remaining=Math.max(0,yellowClickerState.remaining-1);const t=document.getElementById('yellow-clicker-timer');if(t)t.textContent=String(yellowClickerState.remaining);if(!yellowClickerState.remaining)finishYellowClicker();},1000);}
function speakYellowReaction(){if(!('speechSynthesis' in window)||yellowClickerState.score%4!==0)return;try{window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(['Ой!','Ау!','Эй!','Ай!'][Math.floor(Math.random()*4)]);u.lang='ru-RU';u.rate=1.35;u.pitch=1.45;u.volume=.65;window.speechSynthesis.speak(u);}catch(e){}}
function playYellowClickSound(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;yellowClickerAudio=yellowClickerAudio||new C();if(yellowClickerAudio.state==='suspended')yellowClickerAudio.resume();const c=yellowClickerAudio,n=c.currentTime,o=c.createOscillator(),g=c.createGain();o.type='triangle';o.frequency.setValueAtTime(420+Math.random()*180,n);o.frequency.exponentialRampToValueAtTime(150+Math.random()*70,n+.11);g.gain.setValueAtTime(.0001,n);g.gain.exponentialRampToValueAtTime(.13,n+.008);g.gain.exponentialRampToValueAtTime(.0001,n+.14);o.connect(g);g.connect(c.destination);o.start(n);o.stop(n+.15);}catch(e){}}
function registerYellowClick(){if(!yellowClickerState||yellowClickerState.finished)return;if(!yellowClickerState.started)startYellowClicker();if(yellowClickerState.finished)return;yellowClickerState.score++;const s=document.getElementById('yellow-clicker-score');if(s)s.textContent=String(yellowClickerState.score);const faces=['cry','sad','angry','scared','cold','strained','shocked','nervous','dizzy'];const face=document.getElementById('yellow-clicker-face');if(face)face.className='yellow-clicker-head emotion-'+faces[Math.floor(Math.random()*faces.length)];const r=document.getElementById('yellow-clicker-reaction');if(r)r.textContent=yellowClickerReactions[Math.floor(Math.random()*yellowClickerReactions.length)];const t=document.getElementById('yellow-clicker-hit');if(t){t.classList.remove('is-hit');void t.offsetWidth;t.classList.add('is-hit');}const shell=document.querySelector('.yellow-clicker-shell');if(shell){shell.classList.remove('yellow-shake');void shell.offsetWidth;shell.classList.add('yellow-shake');}playYellowClickSound();speakYellowReaction();}

// ================ ДОГОНЯЛКИ В ОДИНЦОВО 💀🩷 ================
let odintsovoGame=null;
const ODINTSOVO_ROUTE=['КЛАСС','КОРИДОР','СТОЛОВАЯ','ЛЕСТНИЦА','КЛАСС','КОРИДОР','СТОЛОВАЯ','ЛЕСТНИЦА','КЛАСС','КОРИДОР','СТОЛОВАЯ','ЛЕСТНИЦА'];

// ================ ДОГОНЯЛКИ В ОДИНЦОВО 💀🩷 ================


function drawOdintsovoPreview(canvas,selected=0){
 if(!canvas)return;const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.clearRect(0,0,390,590);
 const sky=ctx.createLinearGradient(0,0,0,450);sky.addColorStop(0,'#cce8f4');sky.addColorStop(1,'#eee0c5');ctx.fillStyle=sky;ctx.fillRect(0,0,390,450);
 ctx.fillStyle='#b9d8a4';ctx.fillRect(0,0,390,34);ctx.fillStyle='#304638';ctx.font='bold 14px system-ui';ctx.fillText('ШКОЛА · 1 ЭТАЖ · КЛАСС',14,23);
 for(let i=0;i<3;i++){ctx.fillStyle='#a8d9ef';ctx.fillRect(24+i*116,105,90,58);ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.strokeRect(24+i*116,105,90,58);ctx.fillStyle='#a66c42';ctx.fillRect(18+i*120,300,94,17);ctx.fillStyle='#755039';ctx.fillRect(25+i*120,317,7,90);ctx.fillRect(96+i*120,317,7,90);}
 ctx.fillStyle='#b8b7a9';ctx.fillRect(0,430,390,160);ctx.fillStyle='#8c8b7f';ctx.fillRect(0,430,390,8);
 for(let i=0;i<4;i++){ctx.fillStyle=i%2?'#d77b59':'#c68b4b';ctx.fillRect(245+i*34,390-i*9,24,34);}
 const person=(x,y,label,emoji)=>{ctx.font='48px system-ui';ctx.textAlign='center';ctx.fillText(emoji,x,y);ctx.font='bold 12px system-ui';ctx.fillStyle='#263a32';ctx.fillText(label,x,y+12);};
 person(122,410,selected?'ТИМОФЕЙ':'КОБИЛДЖОН',selected?'🧍‍♂️':'🏃');person(260,410,selected?'КОБИЛДЖОН':'ТИМОФЕЙ',selected?'🏃':'🧍‍♂️');
 ctx.textAlign='left';
}
function openOdintsovoChase(gameId=null){
 if(odintsovoGame)closeOdintsovoChase();
 const overlay=document.createElement('div');overlay.id='odintsovo-chase-overlay';overlay.className='odintsovo-overlay';
 overlay.innerHTML='<section class="odintsovo-shell"><header class="odintsovo-head"><button type="button" class="odintsovo-back" aria-label="Закрыть игру">×</button><div><strong>ДОГОНЯЛКИ В ОДИНЦОВО 💀🩷</strong><small>Школьный побег · 3 этажа</small></div><span>💀🩷</span></header><div class="odintsovo-picker" id="odintsovo-picker"><b>ВЫБЕРИ ПЕРСОНАЖА</b><div class="odintsovo-character-choice"><button type="button" id="odintsovo-prev">‹</button><div class="odintsovo-character-card"><div id="odintsovo-avatar" class="odintsovo-avatar">🏃</div><strong id="odintsovo-char-name">КОБИЛДЖОН</strong><small id="odintsovo-char-role">УБЕГАЮЩИЙ · СПАСАЙСЯ ИЗ ШКОЛЫ</small></div><button type="button" id="odintsovo-next">›</button></div><p class="odintsovo-picker-note">Пробеги через классы, коридоры и столовую. Спускайся по лестницам между тремя этажами!</p><button type="button" id="odintsovo-start" class="odintsovo-start">НАЧАТЬ ПОГОНЮ</button></div><div class="odintsovo-preview"><div class="odintsovo-hud"><div><small id="odintsovo-level">ПРЕДПРОСМОТР · 1 ЭТАЖ</small><strong id="odintsovo-gap">КОБИЛДЖОН VS ТИМОФЕЙ</strong></div><b id="odintsovo-timer">🏫</b></div><div class="odintsovo-progress"><i id="odintsovo-progress-fill"></i></div><canvas id="odintsovo-canvas" width="390" height="590"></canvas><div class="odintsovo-controls" id="odintsovo-controls" hidden><button type="button" id="odintsovo-dash" class="odintsovo-dash"><b>⚡</b><span>РЫВОК</span><small id="odintsovo-dash-time">ГОТОВ</small></button><button type="button" id="odintsovo-jump" class="odintsovo-jump"><b>↗</b><span>ПРЫЖОК</span><small>ПЕРЕПРЫГИВАЙ</small></button></div><p class="odintsovo-hint" id="odintsovo-hint" hidden>Не дай себя поймать!</p></div><div class="odintsovo-result" id="odintsovo-result" hidden><div id="odintsovo-result-emoji">🏁</div><div id="odintsovo-street-scene" class="odintsovo-street-scene" hidden><span class="odintsovo-school">🏫</span><span class="odintsovo-tim">🧍‍♂️<small>ТИМОФЕЙ</small></span><span class="odintsovo-kob">🏃‍♂️<small>КОБИЛДЖОН</small></span></div><h2 id="odintsovo-result-title">ПОБЕДА!</h2><p id="odintsovo-result-text"></p><button type="button" id="odintsovo-again">ЕЩЁ РАЗ</button><button type="button" id="odintsovo-exit">ВЫЙТИ</button></div></section>';
 document.body.appendChild(overlay);const $=id=>overlay.querySelector('#'+id);let selected=0;
 const choose=()=>{if(odintsovoGame)odintsovoGame.selected=selected;$('odintsovo-avatar').textContent=selected?'🧍‍♂️':'🏃';$('odintsovo-char-name').textContent=selected?'ТИМОФЕЙ':'КОБИЛДЖОН';$('odintsovo-char-role').textContent=selected?'ДОГОНЯЮЩИЙ · ПОЙМАЙ КОБИЛДЖОНА':'УБЕГАЮЩИЙ · СПАСАЙСЯ ИЗ ШКОЛЫ';drawOdintsovoPreview($('odintsovo-canvas'),selected);};
 const safeStart=()=>{try{startOdintsovoRound(selected);}catch(error){console.error('Запуск догонялок:',error);showOnetToast('Не удалось начать игру',error?.message||'Закрой и открой игру ещё раз.');}};
 $('odintsovo-prev').addEventListener('click',()=>{selected=selected?0:1;choose();});
 $('odintsovo-next').addEventListener('click',()=>{selected=selected?0:1;choose();});
 overlay.addEventListener('click',event=>{const closeButton=event.target.closest('.odintsovo-back,#odintsovo-exit');if(closeButton){event.preventDefault();event.stopPropagation();closeOdintsovoChase();}},true);
 $('odintsovo-start').addEventListener('click',safeStart);
 $('odintsovo-again').addEventListener('click',safeStart);
 $('odintsovo-exit').addEventListener('click',closeOdintsovoChase);
 $('odintsovo-jump').addEventListener('click',()=>odintsovoJump());
 $('odintsovo-dash').addEventListener('click',()=>odintsovoDash());
 overlay.addEventListener('click',event=>{if(event.target===overlay)closeOdintsovoChase();});
 overlay._$=$;odintsovoGame={overlay,selected,gameId:gameId?String(gameId):null,raf:0,cleanup:null};choose();
}
function closeOdintsovoChase(){const g=odintsovoGame;if(!g)return;if(g.raf)cancelAnimationFrame(g.raf);g.cleanup?.();g.overlay.remove();odintsovoGame=null;}
function startOdintsovoRound(selected){
 const g=odintsovoGame;if(!g)return;if(g.raf)cancelAnimationFrame(g.raf);
 const $=g.overlay._$;
 $('odintsovo-picker').hidden=true;
 g.selected=selected;g.finished=false;g.startedAt=performance.now();g.lastAt=g.startedAt;g.progress=0;g.botProgress=selected?300:-180;g.playerJump=0;g.botJump=0;g.playerVy=0;g.botVy=0;g.dashUntil=0;g.dashReadyAt=0;
 g.routeLength=12*480;g.obstacles=[];
 $('odintsovo-result').hidden=true;$('odintsovo-controls').hidden=false;$('odintsovo-hint').hidden=false;
 $('odintsovo-hint').textContent='Бег автоматический. Прыгай когда захочешь, рывок ускоряет на короткое время.';
 const canvas=$('odintsovo-canvas'),ctx=canvas.getContext('2d');g.ctx=ctx;
 const jump=()=>{if(!g.finished&&g.playerJump<=0){g.playerVy=620;g.playerJump=1;}};const dash=()=>{const n=performance.now();if(!g.finished&&n>=g.dashReadyAt){g.dashUntil=n+800;g.dashReadyAt=n+10000;}};
 g.jump=jump;g.dash=dash;const key=e=>{if(e.code==='Space'||e.code==='ArrowUp'){e.preventDefault();jump();}if(e.code==='ShiftLeft'||e.code==='ShiftRight'){e.preventDefault();dash();}};window.addEventListener('keydown',key);g.cleanup=()=>window.removeEventListener('keydown',key);
 const rr=(x,y,w,h,r,fill,stroke)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.stroke();}};
 function person(x,y,name,color,height,phase,isTim){
  const run=Math.sin(phase),lift=Math.max(0,Math.cos(phase*2))*2;
  ctx.save();ctx.translate(x,y-height);
  ctx.fillStyle='rgba(20,27,30,.22)';ctx.beginPath();ctx.ellipse(0,3,19,6,0,0,Math.PI*2);ctx.fill();
  for(let side=-1;side<=1;side+=2){
   const swing=Math.sin(phase+side*Math.PI/2);
   ctx.save();ctx.translate(side*6,-27);ctx.rotate(swing*.48);
   ctx.strokeStyle='#27313a';ctx.lineWidth=8;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(side*2,15);ctx.lineTo(side*7+swing*5,29+lift);ctx.stroke();
   ctx.strokeStyle='#f1f0e9';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(side*7+swing*5,29+lift);ctx.lineTo(side*13+swing*5,29+lift);ctx.stroke();ctx.restore();
  }
  ctx.fillStyle=isTim?'#174f82':'#9b5b19';ctx.beginPath();ctx.roundRect(-17,-65,9,27,4);ctx.fill();
  const body=ctx.createLinearGradient(-14,-64,15,-26);body.addColorStop(0,color);body.addColorStop(1,isTim?'#14518b':'#b96c21');ctx.fillStyle=body;ctx.beginPath();ctx.roundRect(-14,-66,28,40,8);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.25)';ctx.fillRect(-8,-61,3,27);ctx.fillStyle='rgba(20,25,30,.22)';ctx.fillRect(1,-60,3,27);
  for(let side=-1;side<=1;side+=2){
   const swing=Math.sin(phase+side*Math.PI);ctx.save();ctx.translate(side*12,-58);ctx.rotate(swing*.72);
   ctx.strokeStyle=color;ctx.lineWidth=8;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(side*4,13);ctx.lineTo(side*2+swing*5,22);ctx.stroke();
   ctx.fillStyle='#edbd9e';ctx.beginPath();ctx.arc(side*2+swing*5,24,4,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  ctx.fillStyle='#edbd9e';ctx.beginPath();ctx.arc(0,-82,15,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=isTim?'#35251d':'#241b17';ctx.beginPath();ctx.arc(0,-87,15,Math.PI,Math.PI*2);ctx.lineTo(13,-82);ctx.quadraticCurveTo(8,-91,3,-89);ctx.quadraticCurveTo(-4,-94,-13,-84);ctx.closePath();ctx.fill();
  ctx.fillStyle='#252525';ctx.beginPath();ctx.arc(-5,-81,1.8,0,Math.PI*2);ctx.arc(5,-81,1.8,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#7d342c';ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(0,-75,4,.2,Math.PI-.2);ctx.stroke();
  if(isTim){ctx.fillStyle='#f1f1ef';ctx.fillRect(-13,-91,26,3);}
  ctx.fillStyle='rgba(255,255,255,.94)';ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.strokeStyle='rgba(20,30,35,.55)';ctx.lineWidth=3;ctx.strokeText(name,0,-108);ctx.fillText(name,0,-108);
  ctx.restore();
 }
 function draw(now){
  const seg=Math.min(11,Math.floor(g.progress/480)),floor=Math.floor(seg/4)+1,kind=seg%4,local=(g.progress%480)/480;
  const labels=['КЛАСС','КОРИДОР','СТОЛОВАЯ','ЛЕСТНИЦА'];
  ctx.clearRect(0,0,390,590);
  function rect(x,y,w,h,r,color,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.stroke();}}
  function room(type,level,shift){
   ctx.save();ctx.translate(shift,0);
   const wall=ctx.createLinearGradient(0,0,0,440);wall.addColorStop(0,'#c7e9f4');wall.addColorStop(1,'#e6dfc9');ctx.fillStyle=wall;ctx.fillRect(0,0,390,440);
   ctx.fillStyle='#b9d79e';ctx.fillRect(0,0,390,38);ctx.fillStyle='#304638';ctx.font='bold 14px system-ui';ctx.fillText('ШКОЛА · '+level+' ЭТАЖ · '+labels[type],14,25);
   if(type===0){
    for(let i=0;i<3;i++){rect(24+i*118,72,92,67,5,'#a8d9ef','#fff');ctx.fillStyle='#fff';ctx.fillRect(68+i*118,74,4,63);}
    for(let i=0;i<3;i++){const x=28+i*126;rect(x,280,94,15,3,'#a96e42');ctx.fillStyle='#70482f';ctx.fillRect(x+7,295,6,48);ctx.fillRect(x+80,295,6,48);}
   }else if(type===1){
    for(let i=0;i<5;i++){const x=18+i*82;rect(x,72,54,104,5,'#9bc7d7','#f7f5eb');rect(x+4,188,47,105,4,'#b77d58','#76513b');}
    ctx.fillStyle='#f8f2e7';ctx.font='bold 15px system-ui';ctx.fillText('КОРИДОР',150,225);
   }else if(type===2){
    for(let i=0;i<3;i++){const x=18+i*126;rect(x,258,94,16,4,'#d1d6dc','#fff');rect(x+13,221,68,35,5,'#d9a85e','#fff');}
    ctx.fillStyle='#805b3d';ctx.font='bold 16px system-ui';ctx.fillText('СТОЛОВАЯ',140,195);
   }else{
    // A real stairwell between floors: upper landing behind, a long descending
    // flight in the foreground, and the lower-floor landing below it.
    const t=Math.max(0,Math.min(1,local));
    const sky=ctx.createLinearGradient(0,0,0,590);
    sky.addColorStop(0,'#d7e3e7');sky.addColorStop(.58,'#b8c5c8');sky.addColorStop(1,'#89989d');
    ctx.fillStyle=sky;ctx.fillRect(0,0,390,590);
    // Upper-floor doorway and corridor, visibly higher than the stair flight.
    ctx.fillStyle='#8c999d';ctx.fillRect(0,0,390,112);
    ctx.fillStyle='#e8e4d9';ctx.fillRect(0,105,390,12);
    ctx.fillStyle='#9a7658';ctx.fillRect(145,18,100,94);
    ctx.fillStyle='#c2dce3';ctx.fillRect(153,25,84,82);
    ctx.fillStyle='#f0eee7';ctx.fillRect(0,112,390,7);
    // Tall stairwell walls and vertical shaft, with depth and wall details.
    ctx.fillStyle='#d5d9d5';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(112,82);ctx.lineTo(112,590);ctx.lineTo(0,590);ctx.closePath();ctx.fill();
    ctx.fillStyle='#c5cece';ctx.beginPath();ctx.moveTo(390,0);ctx.lineTo(278,82);ctx.lineTo(278,590);ctx.lineTo(390,590);ctx.closePath();ctx.fill();
    ctx.fillStyle='#9aa8ab';ctx.beginPath();ctx.moveTo(112,82);ctx.lineTo(278,82);ctx.lineTo(390,590);ctx.lineTo(0,590);ctx.closePath();ctx.fill();
    // Wall-mounted lights, framed noticeboard and floor-number plaque.
    for(const side of [0,1]){
      const x=side?315:35;
      ctx.fillStyle='#f6e8b8';ctx.beginPath();ctx.roundRect(x,155,side?42:42,12,5);ctx.fill();
      ctx.fillStyle='rgba(255,244,190,.18)';ctx.beginPath();ctx.ellipse(x+21,176,35,18,0,0,Math.PI*2);ctx.fill();
    }
    ctx.fillStyle='#eee8d8';ctx.fillRect(18,225,65,84);ctx.strokeStyle='#8e9b9e';ctx.lineWidth=4;ctx.strokeRect(18,225,65,84);
    ctx.fillStyle='#52646a';ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.fillText('ЭТАЖ '+level,50,245);ctx.fillText('ЛЕСТНИЦА',50,265);
    // Descending steps: broad, individually shaded treads move upward as the
    // camera and runners travel down the flight toward the lower landing.
    const shift=t*148;
    for(let i=0;i<17;i++){
      const base=130+i*31-shift;
      const y=base;
      if(y<-36||y>560)continue;
      const spread=48+i*7.2;
      const left=195-spread,right=195+spread;
      const rise=15;
      ctx.fillStyle='#65767c';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.lineTo(right+8,y+rise);ctx.lineTo(left-8,y+rise);ctx.closePath();ctx.fill();
      ctx.fillStyle=i%2?'#d9ddda':'#c3cccb';ctx.beginPath();ctx.moveTo(left-8,y+rise);ctx.lineTo(right+8,y+rise);ctx.lineTo(right+12,y+rise+8);ctx.lineTo(left-12,y+rise+8);ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left-7,y+rise+1);ctx.lineTo(right+7,y+rise+1);ctx.stroke();
      ctx.fillStyle='rgba(38,52,57,.22)';ctx.fillRect(left-7,y+rise+8,right-left+14,4);
    }
    // Solid side stringers and metal handrails run down both sides of the flight.
    ctx.fillStyle='#7d8c90';ctx.beginPath();ctx.moveTo(100,112);ctx.lineTo(34,590);ctx.lineTo(75,590);ctx.lineTo(137,112);ctx.closePath();ctx.fill();
    ctx.fillStyle='#7d8c90';ctx.beginPath();ctx.moveTo(290,112);ctx.lineTo(315,590);ctx.lineTo(356,590);ctx.lineTo(253,112);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#465960';ctx.lineWidth=11;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(105,105);ctx.lineTo(48,590);ctx.stroke();
    ctx.beginPath();ctx.moveTo(285,105);ctx.lineTo(342,590);ctx.stroke();
    ctx.strokeStyle='#e4eaeb';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(105,101);ctx.lineTo(48,586);ctx.stroke();
    ctx.beginPath();ctx.moveTo(285,101);ctx.lineTo(342,586);ctx.stroke();
    // Lower floor is physically below the stairs; its landing and doorway
    // rise into view only as the runners approach the bottom of the flight.
    const reveal=Math.max(0,Math.min(1,(t-.68)/.32));
    ctx.save();ctx.globalAlpha=reveal;
    ctx.fillStyle='#e8e3d7';ctx.fillRect(0,445,390,145);
    ctx.fillStyle='#9c7858';ctx.fillRect(133,350,124,112);
    ctx.fillStyle='#c5e0e7';ctx.fillRect(143,360,104,102);
    ctx.fillStyle='#f6f1e7';ctx.fillRect(0,445,390,9);
    ctx.fillStyle='#b9a98e';ctx.fillRect(0,454,390,136);
    ctx.fillStyle='#8f8b7e';ctx.fillRect(0,454,390,7);
    ctx.restore();
    // Ceiling/floor edge of the upper level remains clearly above the steps.
    ctx.fillStyle='#f5f0e5';ctx.fillRect(0,110,390,7);
    ctx.fillStyle='#52646a';ctx.font='bold 14px system-ui';ctx.textAlign='center';
    ctx.fillText('СПУСК С '+level+' НА '+(level+1)+' ЭТАЖ',195,135);
    ctx.textAlign='left';
   }
   if(type!==3){ctx.fillStyle=type===2?'#b8a88f':'#a8a99f';ctx.fillRect(0,440,390,150);ctx.fillStyle='#8c8b7f';ctx.fillRect(0,440,390,8);}
   ctx.restore();
  }
  if(kind===3){
    room(kind,floor,0);
    // The next floor emerges from below only at the end of the descent.
    if(local>.82){
      ctx.save();ctx.beginPath();ctx.rect(0,500,390,90);ctx.clip();
      room(1,floor+1,0);ctx.restore();
    }
  }else{
    room(kind,floor,-local*390);
    if(seg<11)room((seg+1)%4,Math.floor((seg+1)/4)+1,(1-local)*390);
  }
  const pose=world=>{const s=Math.floor(world/480)%4,l=(world%480)/480;return s===3?292+l*174:432;};
  const separation=Math.max(-132,Math.min(132,(g.botProgress-g.progress)*.30));
  const dodge=Math.sin(g.botProgress*.012)*13+(now<g.aiBurstUntil?Math.sin(now*.035)*8:0);
  const otherX=Math.max(48,Math.min(342,180+separation+dodge));
  person(180,pose(g.progress),g.selected?'ТИМОФЕЙ':'КОБИЛДЖОН',g.selected?'#247cc5':'#e0a13d',g.playerJump*70,g.progress*.035,g.selected===1);
  person(otherX,pose(g.botProgress),g.selected?'КОБИЛДЖОН':'ТИМОФЕЙ',g.selected?'#e0a13d':'#247cc5',g.botJump*70,g.botProgress*.035,g.selected===0);
  if(now<g.dashUntil){ctx.fillStyle='#ffffff88';ctx.fillRect(95,405,36,4);ctx.fillRect(82,416,46,4);}
 }
 function finish(won,reason){
  if(g.finished)return;g.finished=true;if(g.raf)cancelAnimationFrame(g.raf);const elapsed=Math.max(1,Math.round((performance.now()-g.startedAt)/1000)),points=won?1200+Math.max(0,900-elapsed*5):Math.max(1,Math.round(g.progress/g.routeLength*1000));void saveGameBest('chase',points);if(g.gameId){const result={points,seconds:elapsed,escaped:!!(!selected&&won),caught:!!(selected&&won)};const state=odintsovoChallengeStates.get(g.gameId);sendOdintsovoEvent({type:'result',gameId:g.gameId,playerId:String(myProfile.id),result}).then(()=>{if(state){state.results[String(myProfile.id)]=result;renderOdintsovoChallenge(state);}}).catch(error=>{console.error('Сохранение результата догонялок:',error);showOnetToast('Не удалось сохранить результат',error.message||'Попробуй ещё раз.');});}
  $('odintsovo-controls').hidden=true;$('odintsovo-hint').hidden=true;$('odintsovo-result').hidden=false;$('odintsovo-result-emoji').textContent=won?'🏆':'💀';
  $('odintsovo-result-title').textContent=won?(selected?'ТИМОФЕЙ ПОЙМАЛ!':'КОБИЛДЖОН СБЕЖАЛ!'):(selected?'КОБИЛДЖОН СБЕЖАЛ!':'ГОЛДА😂');
  $('odintsovo-result-text').textContent=reason+' Результат: '+points+' очков.';
  if(!selected&&won){$('odintsovo-result-emoji').textContent='🏫💨';$('odintsovo-street-scene').hidden=false;$('odintsovo-result-text').textContent='Снаружи школы Тимофей стоит у входа, а Кобилджон уже убегает по улице! Рекорд: '+points+' очков.';}else{$('odintsovo-street-scene').hidden=true;}
  if(!selected&&!won)$('odintsovo-result-title').textContent='ГОЛДА😂';if(selected&&won){$('odintsovo-result-title').textContent='ГОЛДА😂';$('odintsovo-result-text').textContent='Тимофей поймал Кобилджона! Кобилджон кричит: «ГОЛДА😂». Результат: '+points+' очков.';}
 }
 function tick(now){
  if(g.finished)return;
  const dt=Math.min(.04,(now-g.lastAt)/1000||.016);g.lastAt=now;
  const active=now<g.dashUntil;
  const runnerHuman=!selected;
  const runnerProgress=runnerHuman?g.progress:g.botProgress;
  const chaserProgress=runnerHuman?g.botProgress:g.progress;
  const liveGap=runnerProgress-chaserProgress;
  if(!g.aiThinkAt||now>=g.aiThinkAt){
   g.aiThinkAt=now+360+Math.random()*240;
   if(selected===0){
    g.aiBurstUntil=now+(liveGap>180?900:liveGap>80?560:260);
    g.aiBurstPower=liveGap>180?1.18:liveGap>80?1.10:1.02;
   }else{
    g.aiBurstUntil=now+(liveGap<100?1050:liveGap<190?720:360);
    g.aiBurstPower=liveGap<100?1.22:liveGap<190?1.13:1.04;
   }
  }
  const humanBase=selected?232:222,aiBase=selected?218:226;
  const humanSpeed=humanBase*(active?2:1);
  const aiSpeed=aiBase*(now<g.aiBurstUntil?g.aiBurstPower:1);
  g.progress+=humanSpeed*dt;g.botProgress+=aiSpeed*dt;
  g.playerVy-=1400*dt;g.playerJump=Math.max(0,g.playerJump+g.playerVy*dt/600);if(!g.playerJump)g.playerVy=0;
  g.botVy-=1400*dt;g.botJump=Math.max(0,g.botJump+g.botVy*dt/600);if(!g.botJump)g.botVy=0;
  const rp=runnerHuman?g.progress:g.botProgress,cp=runnerHuman?g.botProgress:g.progress,gap=rp-cp;
  if(gap<=20&&rp>220){finish(selected===1,'Тимофей догнал Кобилджона!');return;}
  if(rp>=g.routeLength){finish(selected===0,selected===0?'Кобилджон добежал до выхода!':'Кобилджон успел выбежать из школы.');return;}
  const seg=Math.min(11,Math.floor(g.progress/480)),floor=Math.floor(seg/4)+1;
  $('odintsovo-level').textContent=floor+' ЭТАЖ · '+['КЛАСС','КОРИДОР','СТОЛОВАЯ','ЛЕСТНИЦА'][seg%4];
  $('odintsovo-gap').textContent=gap>120?'СОПЕРНИК ОТСТАЁТ':gap>25?'ПОГОНЯ РЯДОМ':'СОВСЕМ БЛИЗКО!';
  $('odintsovo-timer').textContent=Math.floor((now-g.startedAt)/60000)+':'+String(Math.floor((now-g.startedAt)/1000)%60).padStart(2,'0');
  $('odintsovo-progress-fill').style.width=Math.min(100,g.progress/g.routeLength*100)+'%';
  $('odintsovo-dash-time').textContent=now>=g.dashReadyAt?'ГОТОВ':Math.ceil((g.dashReadyAt-now)/1000)+' СЕК';
  $('odintsovo-dash').disabled=now<g.dashReadyAt;
  $('odintsovo-jump').classList.remove('is-ready');
  $('odintsovo-hint').textContent='БЕГИ ПО ШКОЛЕ. ПРЫЖОК — ДЛЯ МАНЁВРА, РЫВОК — ЧТОБЫ УСКОРИТЬСЯ.';
  draw(now);g.raf=requestAnimationFrame(tick);
 }
 g.raf=requestAnimationFrame(tick);
}
function odintsovoJump(){odintsovoGame?.jump?.();}function odintsovoDash(){odintsovoGame?.dash?.();}

function finishYellowClicker(){if(!yellowClickerState||yellowClickerState.finished)return;yellowClickerState.finished=true;clearInterval(yellowClickerState.timer);yellowClickerState.timer=null;let best=yellowClickerState.score;try{const oldBest=Number(localStorage.getItem('onet_yellow_clicker_best')||0);best=Math.max(best,oldBest);localStorage.setItem('onet_yellow_clicker_last',String(yellowClickerState.score));localStorage.setItem('onet_yellow_clicker_best',String(best));}catch(e){}void saveGameBest('clicker', yellowClickerState.score);const t=document.getElementById('yellow-clicker-hit');if(t){t.disabled=true;t.classList.add('is-finished');}const face=document.getElementById('yellow-clicker-face');if(face)face.className='yellow-clicker-head emotion-dead';const h=document.getElementById('yellow-clicker-hint');if(h)h.textContent='РЕЗУЛЬТАТ СОХРАНЁН · '+yellowClickerState.score+' ОЧКОВ · РЕКОРД '+best;const r=document.getElementById('yellow-clicker-reaction');if(r)r.textContent='💀 ФИНИШ!';document.getElementById('yellow-clicker-again')?.setAttribute('hidden','');if(yellowClickerState.gameId){const gameId=yellowClickerState.gameId,score=yellowClickerState.score;sendYellowEvent({type:'result',gameId,playerId:String(myProfile.id),score}).catch(e=>console.error('Сохранение результата кликера:',e));}yellowClickerState.closeTimer=setTimeout(()=>closeYellowClicker(),2400);}
