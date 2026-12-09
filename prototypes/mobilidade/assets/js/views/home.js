// Início (hero + atalhos) e Perfil (idioma, sobre o app, opções do protótipo).

import { APP, LOCALE } from '../config.js';
import { esc, icon, initials } from '../utils.js';
import { getLocale, t } from '../i18n/index.js';
import { isBusy } from '../store.js';
import { hrefFor } from '../router.js';
import { currentUser, homeOrder } from '../model.js';
import { viewHtml } from './components.js';

// Campo com botão de copiar (usuário, matrícula, dispositivo, e-mail). Sem valor, o botão fica desativado.
function copyFieldHtml(field, value, prefix = '', cls = '') {
  return `
  <p class="copy-field${cls ? ` ${cls}` : ''}">${prefix ? `<span>${esc(prefix)}</span> ` : ''}<span class="copy-field__value">${esc(value || '—')}</span><button type="button" class="copy-btn" data-action="copy" data-copy="${field}" aria-label="${esc(t(`copy.${field}`))}" title="${esc(t(`copy.${field}`))}"${value ? '' : ' disabled'}><span class="copy-btn__idle">${icon('copy')}</span><span class="copy-btn__done">${icon('check')}</span></button></p>`;
}

function linkCardHtml(path, iconName, label) {
  return `<a class="action-card" href="${hrefFor(path)}">${icon(iconName)}<span>${esc(label)}</span></a>`;
}

// Atalho que dispara uma sincronização: mostra "Atualizando..." e gira o ícone enquanto roda.
function syncCardHtml({ action, iconName, label, busyLabel }) {
  const busy = isBusy(action);
  return `
  <button type="button" class="action-card${busy ? ' is-busy' : ''}" data-action="${action}"${busy ? ' disabled aria-busy="true"' : ''}>
    ${busy && action === 'downloadDatabase' ? '<span class="spinner spinner--sm" aria-hidden="true"></span>' : icon(iconName)}
    <span>${esc(busy ? busyLabel : label)}</span>
  </button>`;
}

// Ordem em andamento: abre direto as operações dela. Sem ordem em andamento, abre a lista filtrada.
function progressCardHtml() {
  const current = homeOrder();
  const pct = current ? current.progress : 0;
  const title = t(current && current.paused ? 'home.progressPaused' : 'home.progressTitle');
  const text = current ? t('home.progressText', { pct }) : t('home.progressNone');
  const href = current ? `ordens/${encodeURIComponent(current.order.code)}` : 'ordens?aba=andamento';
  const alert = current && current.autoPaused ? `
    <span class="progress-card__alert">
      ${icon('clock')}
      <span><strong>${esc(t('home.autoPausedTitle', { op: current.autoPaused.number }))}</strong><br>${esc(t('home.autoPausedText'))}</span>
    </span>` : '';
  return `
  <a class="progress-card${alert ? ' progress-card--alert' : ''}" href="${hrefFor(href)}">
    <span class="progress-card__title">${esc(title)}${current ? ` <span class="progress-card__code">${esc(current.order.code)}</span>` : ''}</span>
    <span class="progress-card__text">${esc(text)}</span>
    <span class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(title)}">
      <span class="progress-fill" style="width:${pct}%"></span>
    </span>
    ${alert}
  </a>`;
}

export function homeView() {
  const user = currentUser();
  return viewHtml(`
    <section class="hero">
      <p class="hero__greeting">${esc(t('home.greeting'))}</p>
      <h1 id="page-title" class="hero__name" tabindex="-1">${esc(user.name)}</h1>
      ${copyFieldHtml('username', user.username, t('home.userPrefix'), 'hero__id')}
      <div class="hero__meta">
        ${copyFieldHtml('registration', user.registration, t('home.registrationPrefix'))}
        ${copyFieldHtml('device', user.deviceId, t('home.devicePrefix'))}
      </div>
      ${progressCardHtml()}
    </section>

    <section class="section" aria-labelledby="home-activities">
      <div class="section__header">
        <h2 id="home-activities">${esc(t('home.sectionActivities'))}</h2>
      </div>
      <div class="card-grid">
        ${linkCardHtml('ordens', 'clipboard', t('home.cardOrders'))}
        ${linkCardHtml('solicitacao', 'plus', t('home.cardRequest'))}
        ${linkCardHtml('notas', 'bookmark', t('home.cardNotes'))}
        ${linkCardHtml('eventos', 'checklist', t('home.cardEvents'))}
      </div>
    </section>

    <section class="section" aria-labelledby="home-tools">
      <div class="section__header">
        <h2 id="home-tools">${esc(t('home.sectionTools'))}</h2>
      </div>
      <div class="card-grid">
        ${syncCardHtml({ action: 'downloadDatabase', iconName: 'download', label: t('home.cardDownloadDb'), busyLabel: t('common.downloading') })}
        ${syncCardHtml({ action: 'syncCatalogs', iconName: 'sync', label: t('home.cardCatalogs'), busyLabel: t('common.updating') })}
        ${linkCardHtml('matricula', 'edit', t('home.cardRegistration'))}
        ${syncCardHtml({ action: 'syncLocations', iconName: 'sync', label: t('home.cardLocations'), busyLabel: t('common.updating') })}
      </div>
    </section>`, { cls: 'view--home' });
}

function menuRowHtml({ action = '', href = '', link = '', iconName, label, busy = false, busyLabel = '' }) {
  const content = `
    <span class="menu-row__icon">${icon(iconName)}</span>
    <span class="menu-row__label">${esc(busy ? busyLabel : label)}</span>
    <span class="menu-row__chevron">${icon('chevronRight')}</span>`;
  if (link) return `<a class="menu-row" href="${hrefFor(link)}">${content}</a>`;
  if (href) return `<a class="menu-row" href="${esc(href)}" target="_top">${content}</a>`;
  return `<button type="button" id="menu-${esc(action)}" class="menu-row" data-action="${esc(action)}"${busy ? ' disabled aria-busy="true"' : ''}>${content}</button>`;
}

export function profileView() {
  const user = currentUser();
  const locale = getLocale();
  return viewHtml(`
    <div class="page">
      <section class="profile-card">
        <span class="avatar" aria-hidden="true">${esc(initials(user.name))}</span>
        <div class="profile-card__info">
          <h1 id="page-title" class="profile-card__name" tabindex="-1">${esc(user.name)}</h1>
          <p>${esc(t(`roles.${user.role}`))}</p>
          ${copyFieldHtml('email', user.email, '', 'profile-card__email')}
          <div class="profile-card__extra">
            ${copyFieldHtml('registration', user.registration, t('home.registrationPrefix'))}
            ${copyFieldHtml('device', user.deviceId, t('home.devicePrefix'))}
          </div>
        </div>
      </section>

      <h2 class="group-title" id="profile-language-label">${esc(t('profile.language'))}</h2>
      <div class="card card--padded">
        <div class="select-wrap">
          <select id="profile-language" class="input" data-change="setLocale" aria-labelledby="profile-language-label">
            ${LOCALE.available.map((l) => `<option value="${l.id}" lang="${l.tag}"${l.id === locale ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="menu-card">
        ${menuRowHtml({ link: 'perfil/reportes', iconName: 'warning', label: t('report.myTitle') })}
        ${menuRowHtml({ action: 'openAbout', iconName: 'info', label: t('profile.about') })}
      </div>

      <h2 class="group-title">${esc(t('profile.prototypeSection'))}</h2>
      <div class="menu-card">
        ${menuRowHtml({ action: 'resetData', iconName: 'reset', label: t('profile.reset'), busy: isBusy('resetData'), busyLabel: t('profile.resetting') })}
        ${menuRowHtml({ href: APP.hubUrl, iconName: 'grid', label: t('profile.catalog') })}
      </div>
    </div>`);
}
