// Ações da interface: cliques (ACTIONS), envios de formulário (SUBMITS) e mudanças (CHANGES).
// Cada ação lê o estado, chama a camada de dados e atualiza o estado; as telas só desenham.

import { APP, EMERGENCY_ORDER, PHOTO } from './config.js';
import { downloadText, esc, icon, imageToDataUrl, inputToISO, todayISO } from './utils.js';
import { formatDate, setLocale, t } from './i18n/index.js';
import { assignState, getPath, isBusy, mergePath, setBusy, setPath, setState, state } from './store.js';
import { back, backTo, currentRoute, navigate } from './router.js';
import {
  ApiError, api, validateEmergencyInput, validateLogin, validateNoteInput, validateOperationInput, validateRegistration,
  validateRequestInput,
} from './api.js';
import { countEvents, currentUser, noteByCode, orderByCode } from './model.js';
import { defaultUi, loginForm } from './forms.js';
import { setSession } from './session.js';
import { confirmDialog, dialogHeaderHtml, openDialog, progressDialog, showToast } from './ui.js';
import { captureError } from './capture.js';

const hasErrors = (errors) => Object.keys(errors).length > 0;
const stillOn = (routeName) => currentRoute() && currentRoute().name === routeName;
export const refreshDb = () => assignState({ db: api.snapshot() });

/* ---------- erros ---------- */

// Erro inesperado (bug): registra no console e avisa sem derrubar a tela.
export function reportUnexpected(err) {
  console.error('[app]', err);
  if (state.status !== 'ready') return;
  showToast(t('errors.unexpected'), 'error');
  captureError({ message: t('errors.unexpected'), code: 'APP' });
}

function focusField(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
}

// Mostra os erros abaixo dos campos e leva o foco ao primeiro inválido.
function showFieldErrors(form, prefix, errors) {
  mergePath(`forms.${form}`, { errors: { ...errors } });
  const first = Object.keys(errors).find((key) => errors[key] && document.getElementById(`${prefix}-${key}`));
  if (first) focusField(`${prefix}-${first}`);
  showToast(t('errors.checkFields'), 'error');
}

// Erro de operação: mensagens de campo vão para o formulário; o resto vira toast.
export function handleError(err, { form, prefix } = {}) {
  if (!(err instanceof ApiError)) {
    reportUnexpected(err);
    return;
  }
  if (state.db) refreshDb(); // reflete o que mudou enquanto a operação rodava
  const fields = err.fields || {};
  const visible = form ? Object.keys(fields).filter((key) => document.getElementById(`${prefix}-${key}`)) : [];
  if (visible.length) showFieldErrors(form, prefix, fields);
  else {
    setState({});
    showToast(t(err.key, err.vars), 'error');
    captureError({ message: t(err.key, err.vars), code: err.code, status: err.status });
  }
}

// Marca a operação como em andamento (botão ocupado, sem envio duplicado) enquanto ela roda.
export async function withBusy(key, task) {
  if (isBusy(key)) return;
  setBusy(key, true);
  try {
    await task();
  } finally {
    setBusy(key, false);
  }
}

// Textos do modal de carregamento: loading.<prefixo>Title / Text / Done / DoneText.
export const loadingTexts = (prefix) => ({
  title: t(`loading.${prefix}Title`),
  text: t(`loading.${prefix}Text`),
  doneTitle: t(`loading.${prefix}Done`),
  doneText: t(`loading.${prefix}DoneText`),
});

// Sincronização "de fachada" (catálogos, locais, matrículas, ordens): modal de carregamento que
// bloqueia a tela até terminar e toast de sucesso no fim.
function simpleSync(key, prefix, doneKey) {
  return withBusy(key, async () => {
    try {
      await progressDialog({ ...loadingTexts(prefix), task: () => api.sync() });
      showToast(t(doneKey), 'success');
    } catch (err) {
      handleError(err);
    }
  });
}

/* ---------- copiar campos (usuário, matrícula, dispositivo, e-mail) ---------- */

// Cópia síncrona, ainda dentro do toque (funciona também em iframes que bloqueiam a Clipboard API).
function copyViaSelection(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;';
  document.body.appendChild(ta);
  ta.focus({ preventScroll: true });
  ta.select();
  ta.setSelectionRange(0, text.length); // iOS
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function copyText(text) {
  if (copyViaSelection(text)) return Promise.resolve();
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
  return Promise.reject(new Error('clipboard-unavailable'));
}

// Último recurso: deixa o valor selecionado na tela para o usuário copiar pelo aparelho.
function selectContents(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

const COPY_FIELDS = { username: 'username', registration: 'registration', device: 'deviceId', email: 'email' };

async function copyField({ copy }, button) {
  const value = currentUser()[COPY_FIELDS[copy]];
  if (!value) return;
  const valueEl = button && button.parentElement.querySelector('.copy-field__value');
  try {
    await copyText(String(value));
    if (button) {
      button.classList.add('is-copied');
      setTimeout(() => button.classList.remove('is-copied'), 1500);
    }
    showToast(t(`copy.${copy}Done`), 'success');
  } catch {
    if (valueEl) selectContents(valueEl);
    showToast(t('copy.failed'));
  }
}

/* ---------- diálogos ---------- */

function openAbout() {
  openDialog(`
    <div class="dialog__header">
      <div class="about">
        <img class="about__icon" src="assets/img/logo.png" alt="" width="44" height="44">
        <div>
          <h2 id="dialog-title" class="dialog__title">${esc(APP.name)}</h2>
          <span class="version-chip">${esc(t('shell.versionLabel', { version: APP.version, environment: APP.environment }))}</span>
        </div>
      </div>
      <button type="button" class="dialog__close" data-dialog-close="cancel" aria-label="${esc(t('common.close'))}">${icon('close')}</button>
    </div>
    <p class="dialog__meta">${esc(t('about.updatedAt', { date: formatDate(APP.releasedAt) }))}</p>
    <h3 class="dialog__section">${esc(t('about.whatsNew'))}</h3>
    <ul class="changelog">
      ${APP.changelog.map((key) => `<li>${icon('check')}<span>${esc(t(key))}</span></li>`).join('')}
    </ul>
    <button type="button" class="btn btn--secondary btn--block" data-dialog-close="cancel">${esc(t('common.close'))}</button>`);
}

function openPhoto(src, index) {
  if (!src) return;
  openDialog(`
    ${dialogHeaderHtml(t('notes.photoDialogTitle'))}
    <img class="dialog__photo" src="${esc(src)}" alt="${esc(t('notes.photoAlt', { n: index + 1 }))}">`, { variant: 'photo' });
}

/* ---------- fotos da nota ---------- */

export async function attachPhoto(file) {
  const form = state.forms.note;
  if (!file || !form || form.photoProcessing) return;
  const { draftId } = form;
  const setPhotoError = (key, vars) => mergePath('forms.note', { photoProcessing: false, errors: { ...state.forms.note.errors, photos: { key, vars } } });

  if (form.photos.length >= PHOTO.maxPerNote) return setPhotoError('validation.photoLimit', { max: PHOTO.maxPerNote });
  if (!file.type.startsWith('image/')) return setPhotoError('validation.photoType');
  if (file.size > PHOTO.maxFileMb * 1024 * 1024) return setPhotoError('validation.photoSize', { max: PHOTO.maxFileMb });

  mergePath('forms.note', { photoProcessing: true, errors: { ...form.errors, photos: null } });
  try {
    const dataUrl = await imageToDataUrl(file, PHOTO);
    const current = state.forms.note;
    if (!current || current.draftId !== draftId) return undefined; // o rascunho foi descartado
    mergePath('forms.note', { photoProcessing: false, photos: [...current.photos, dataUrl] });
    showToast(t('notes.photoAttached'), 'success');
  } catch (err) {
    console.warn('[app] Falha ao processar a foto.', err);
    if (state.forms.note && state.forms.note.draftId === draftId) setPhotoError('validation.photoRead');
  }
  return undefined;
}

/* ---------- cliques ---------- */

export const ACTIONS = {
  back: ({ fallback }) => back(fallback || ''),
  // Encerra a sessão (sempre com confirmação) e volta ao login (o Perfil e o login têm o link para o
  // catálogo de protótipos).
  logout: async () => {
    const ok = await confirmDialog({
      title: t('shell.logoutTitle'), text: t('shell.logoutText'), confirmLabel: t('shell.logout'), focusCancel: true,
    });
    if (!ok) return;
    setSession(false);
    assignState({ forms: { login: loginForm() }, ui: defaultUi(), picker: null });
    navigate('login', { replace: true });
    showToast(t('login.loggedOut'), 'success');
  },
  copy: copyField,
  togglePassword: () => setPath('forms.login.showPassword', !state.forms.login.showPassword),
  reload: () => window.location.reload(),

  setFilter: ({ path, value }) => setPath(path, value),

  clearSearch: ({ path }) => {
    setPath(path, '');
    const input = document.querySelector(`[data-field="${path}"]`);
    if (input) input.focus();
  },

  /* início */

  downloadDatabase: () => withBusy('downloadDatabase', async () => {
    try {
      const dump = await progressDialog({ ...loadingTexts('db'), task: () => api.exportDatabase() });
      const file = `mobilidade-banco-${todayISO()}.json`;
      downloadText(file, JSON.stringify(dump, null, 2));
      showToast(t('tools.dbExported', { file }), 'success');
    } catch (err) {
      handleError(err);
    }
  }),

  syncCatalogs: () => simpleSync('syncCatalogs', 'catalogs', 'tools.catalogsUpdated'),
  syncLocations: () => simpleSync('syncLocations', 'locations', 'tools.locationsUpdated'),
  syncRegistrations: () => simpleSync('syncRegistrations', 'registrations', 'registration.synced'),
  refreshOrders: () => simpleSync('refreshOrders', 'orders', 'orders.synced'),

  /* perfil */

  openAbout,

  resetData: async () => {
    if (isBusy('resetData')) return;
    const ok = await confirmDialog({ title: t('profile.resetTitle'), text: t('profile.resetText'), confirmLabel: t('profile.resetConfirm'), danger: true });
    if (!ok) return;
    await withBusy('resetData', async () => {
      try {
        const db = await api.reset();
        assignState({ db, ui: defaultUi(), forms: {}, picker: null });
        showToast(t('profile.resetDone'), 'success');
        // A base de exemplo começa sem matrícula: o próximo passo é o primeiro acesso.
        if (!currentUser().registration) navigate('primeiro-acesso', { replace: true });
      } catch (err) {
        handleError(err);
      }
    });
  },

  /* notificações */

  toggleNotification: ({ id }) => {
    const notificationId = Number(id);
    const { expanded } = state.ui.notifications;
    const next = expanded.includes(notificationId) ? expanded.filter((x) => x !== notificationId) : [...expanded, notificationId];
    try {
      api.markNotificationRead(notificationId);
    } catch (err) {
      handleError(err);
    }
    refreshDb();
    setPath('ui.notifications.expanded', next);
  },

  markAllRead: () => {
    try {
      api.markAllNotificationsRead();
    } catch (err) {
      handleError(err);
      return;
    }
    refreshDb();
    setState({});
    showToast(t('notifications.allRead'), 'success');
  },

  /* solicitações */

  refreshRequests: () => withBusy('refreshRequests', async () => {
    showToast(t('myRequests.refreshing'));
    try {
      await api.refreshRequests();
      refreshDb();
      showToast(t('myRequests.refreshed'), 'success');
    } catch (err) {
      handleError(err);
    }
  }),

  /* ordem de emergência */

  removeOperation: ({ number }) => {
    const form = state.forms.emergency;
    mergePath('forms.emergency', { operations: form.operations.filter((op) => op.number !== number) });
  },

  openLocationPicker: () => navigate(`${currentRoute().path}/local`),

  /* seletor de local */

  toggleLocation: ({ code }) => {
    const { expanded } = state.picker;
    setPath('picker.expanded', expanded.includes(code) ? expanded.filter((c) => c !== code) : [...expanded, code]);
  },

  selectLocation: ({ code }) => setPath('picker.selected', code),

  confirmLocation: () => {
    const { target, selected, returnTo } = state.picker;
    const form = state.forms[target];
    if (!selected || !form) return;
    mergePath(`forms.${target}`, { locationCode: selected, errors: { ...form.errors, locationCode: null } }, { silent: true });
    back(returnTo);
  },

  /* notas */

  addPhoto: () => {
    const input = document.getElementById('nn-photo-input');
    if (input) input.click();
  },

  removePhoto: ({ index }) => {
    const form = state.forms.note;
    mergePath('forms.note', { photos: form.photos.filter((_, i) => i !== Number(index)), errors: { ...form.errors, photos: null } });
  },

  viewPhoto: ({ source, code, index }) => {
    const photos = source === 'draft' ? state.forms.note.photos : ((noteByCode(code) || {}).photos || []);
    openPhoto(photos[Number(index)], Number(index));
  },

  /* detalhe da ordem */

  orderTab: ({ tab }) => {
    setPath('ui.orderDetail.tab', tab);
    const button = document.getElementById(`od-tab-${tab}`);
    if (button) button.focus();
  },

  // Documentos vêm do SAP: no aparelho só podem ser baixados.
  downloadDocument: ({ id }) => {
    const order = orderByCode(state.route.params.code);
    const doc = order && order.documents.find((d) => d.id === Number(id));
    if (!doc) return undefined;
    return withBusy(`downloadDocument-${doc.id}`, async () => {
      showToast(t('orderDetail.downloading'));
      try {
        await api.sync();
        showToast(t('orderDetail.downloaded', { name: doc.code }), 'success');
      } catch (err) {
        handleError(err);
      }
    });
  },

  /* eventos */

  syncEvents: () => {
    const group = { type: state.route.params.type, code: state.route.params.code };
    if (!countEvents(group, ['PE', 'PER', 'LE'])) return showToast(t('events.nonePending'));
    return withBusy('syncEvents', async () => {
      showToast(t('events.syncing'));
      try {
        await api.syncEvents(group);
        refreshDb();
        showToast(t('events.synced'), 'success');
      } catch (err) {
        handleError(err);
      }
    });
  },

  reprocessEvents: () => {
    const group = { type: state.route.params.type, code: state.route.params.code };
    if (!countEvents(group, ['ER'])) return showToast(t('events.noneError'));
    return withBusy('reprocessEvents', async () => {
      showToast(t('events.reprocessing'));
      try {
        await api.reprocessEvents(group);
        refreshDb();
        showToast(t('events.requeued'), 'success');
      } catch (err) {
        handleError(err);
      }
    });
  },

  reprocessEvent: ({ id }) => withBusy(`reprocessEvent-${id}`, async () => {
    showToast(t('events.reprocessingOne'));
    try {
      await api.reprocessEvent(Number(id));
      refreshDb();
      showToast(t('events.requeued'), 'success');
    } catch (err) {
      handleError(err);
    }
  }),
};

/* ---------- formulários ---------- */

export const SUBMITS = {
  // Qualquer usuário e senha preenchidos entram. Sem matrícula, o próximo passo é o primeiro acesso.
  login: () => {
    const f = state.forms.login;
    const input = { username: f.username, password: f.password };
    const errors = validateLogin(input);
    if (hasErrors(errors)) return showFieldErrors('login', 'lg', errors);
    return withBusy('login', async () => {
      try {
        await api.login(input);
        // Autenticado: carrega os dados do aparelho antes de abrir o app.
        await progressDialog(loadingTexts('login'));
        setSession(true);
        assignState({ forms: { ...state.forms, login: loginForm() } });
        // Sem matrícula, a tela pedida antes do login fica guardada para depois do primeiro acesso.
        if (!currentUser().registration) {
          navigate('primeiro-acesso', { replace: true });
          return;
        }
        const target = state.redirect || '';
        assignState({ redirect: null });
        navigate(target, { replace: true });
      } catch (err) {
        handleError(err, { form: 'login', prefix: 'lg' });
      }
    });
  },

  request: () => {
    const input = { orderCode: state.forms.request.orderCode };
    const errors = validateRequestInput(input, state.db);
    if (hasErrors(errors)) return showFieldErrors('request', 'rq', errors);
    return withBusy('request', async () => {
      try {
        const created = await api.createRequest(input);
        refreshDb();
        showToast(t('commonOrder.saved', { code: created.orderCode }), 'success');
        if (stillOn('commonOrder')) navigate('solicitacao/minhas', { replace: true });
      } catch (err) {
        handleError(err, { form: 'request', prefix: 'rq' });
      }
    });
  },

  emergency: () => {
    const f = state.forms.emergency;
    const input = {
      locationCode: f.locationCode,
      description: f.description,
      longText: f.longText,
      startAt: inputToISO(f.startAt),
      endAt: inputToISO(f.endAt),
      planningGroupId: f.planningGroupId,
      workCenterId: f.workCenterId,
      priority: f.priority,
      plantId: f.plantId,
      activityTypeId: f.activityTypeId,
      operations: f.operations,
    };
    const errors = validateEmergencyInput(input, state.db);
    if (hasErrors(errors)) return showFieldErrors('emergency', 'em', errors);
    return withBusy('emergency', async () => {
      try {
        const order = await api.createEmergencyOrder(input);
        refreshDb();
        showToast(t('emergency.sent', { code: order.code }), 'success');
        if (stillOn('emergency')) navigate(`ordens/${encodeURIComponent(order.code)}`, { replace: true });
      } catch (err) {
        handleError(err, { form: 'emergency', prefix: 'em' });
      }
    });
  },

  operation: () => {
    const f = state.forms.operation;
    const input = { description: f.description.trim(), longText: f.longText.trim(), plantId: f.plantId, workCenterId: f.workCenterId, people: Number(f.people) };
    const errors = validateOperationInput(input, state.db);
    if (hasErrors(errors)) return showFieldErrors('operation', 'op', errors);
    const emergency = state.forms.emergency;
    const last = emergency.operations.reduce((max, op) => Math.max(max, Number(op.number)), 0);
    const number = String(last + EMERGENCY_ORDER.operationStep).padStart(4, '0');
    mergePath('forms.emergency', {
      operations: [...emergency.operations, { number, ...input }],
      errors: { ...emergency.errors, operations: null },
    }, { silent: true });
    showToast(t('operation.added', { number }), 'success');
    return back('solicitacao/emergencia');
  },

  note: () => {
    const f = state.forms.note;
    if (f.photoProcessing) return undefined;
    const input = {
      type: f.type,
      orderNumber: f.orderNumber,
      locationCode: f.locationCode,
      description: f.description,
      longText: f.longText,
      startAt: inputToISO(f.startAt),
      endAt: inputToISO(f.endAt),
      planningGroupId: f.planningGroupId,
      workCenterId: f.workCenterId,
      failureProbability: f.failureProbability,
      maintenanceImpact: f.maintenanceImpact,
      priority: f.priority,
      photos: f.photos,
    };
    const errors = validateNoteInput(input, state.db);
    if (hasErrors(errors)) return showFieldErrors('note', 'nn', errors);
    const route = currentRoute().name;
    return withBusy('note', async () => {
      try {
        if (f.editCode) {
          const note = await api.updateNote(f.editCode, input);
          refreshDb();
          showToast(t('notes.updated', { code: note.code }), 'success');
          if (stillOn(route)) backTo(`notas/${encodeURIComponent(note.code)}`);
          return;
        }
        const link = f.link ? { orderCode: f.link.orderCode, operation: f.link.operation, point: f.link.point } : null;
        const note = await api.createNote(input, link);
        refreshDb();
        showToast(t('notes.saved', { code: note.code }), 'success');
        if (link) {
          // Volta para a operação com a nota à vista: na etapa do carrossel ou no painel de notas.
          const { orderDetail } = state.ui;
          const op = link.operation;
          if (Number.isInteger(link.point)) {
            const order = orderByCode(link.orderCode);
            const info = order.operations.find((x) => x.number === op).info;
            const offset = (info.safety ? 1 : 0) + (info.text ? 1 : 0);
            setPath('ui.orderDetail.slides', { ...orderDetail.slides, [op]: offset + link.point }, { silent: true });
          } else {
            setPath('ui.orderDetail.panels', { ...orderDetail.panels, [op]: 'notas' }, { silent: true });
          }
          setPath('ui.orderDetail.collapsed', orderDetail.collapsed.filter((x) => x !== op), { silent: true });
          if (stillOn(route)) backTo(`ordens/${encodeURIComponent(link.orderCode)}`);
          return;
        }
        setPath('ui.notes.search', '', { silent: true }); // a nota nova precisa aparecer na lista
        if (stillOn(route)) backTo('notas');
      } catch (err) {
        handleError(err, { form: 'note', prefix: 'nn' });
      }
    });
  },

  registration: () => {
    const { value } = state.forms.registration;
    const errors = validateRegistration(value, currentUser());
    if (hasErrors(errors)) return showFieldErrors('registration', 'rg', errors);
    const first = stillOn('firstAccess');
    return withBusy('registration', async () => {
      try {
        await api.updateRegistration(value);
        refreshDb();
        showToast(t(first ? 'registration.firstSaved' : 'registration.saved'), 'success');
        if (first && stillOn('firstAccess')) {
          const target = state.redirect || '';
          assignState({ redirect: null });
          navigate(target, { replace: true });
        } else if (stillOn('registration')) {
          back('');
        }
      } catch (err) {
        handleError(err, { form: 'registration', prefix: 'rg' });
      }
    });
  },
};

/* ---------- mudanças em campos especiais ---------- */

export const CHANGES = {
  setLocale: (el) => {
    if (setLocale(el.value)) setState({});
  },
};

// Digitação em campos ligados ao estado (data-field). Campos com data-live redesenham a tela
// (buscas, campos que mostram/ocultam partes do formulário); os demais só atualizam o estado.
export function onFieldInput(el, { composing = false } = {}) {
  const path = el.dataset.field;
  const value = el.value;
  const previous = getPath(path);
  const [root, group, key] = path.split('.');

  let rerender = false;
  if ('live' in el.dataset && !composing) {
    rerender = el.dataset.live === 'empty'
      ? !!String(previous || '').trim() !== !!value.trim()
      : true;
  }

  const errors = root === 'forms' && state.forms[group] && state.forms[group].errors;
  if (errors && errors[key]) {
    setPath(`forms.${group}.errors.${key}`, null, { silent: true });
    rerender = true;
  }
  setPath(path, value, { silent: !rerender });
}
