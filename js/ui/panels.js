/**
 * Gerenciador de Painéis Laterais
 * Colapso/expansão, responsividade, estado
 */

export class PanelManager {
  constructor() {
    this.panels = {
      left: { element: null, toggle: null, collapsed: false },
      right: { element: null, toggle: null, collapsed: false }
    };
    this.breakpoint = 1024; // Mobile breakpoint
  }

  init() {
    Object.entries(this.panels).forEach(([side, panel]) => {
      panel.element = document.getElementById(`panel-${side}`);
      panel.toggle = document.getElementById(`toggle-${side}`);
      panel.toggle?.addEventListener('click', () => this.togglePanel(side));
    });

    // Em telas pequenas os painéis começam recolhidos (o cabeçalho continua visível)
    const media = window.matchMedia(`(max-width: ${this.breakpoint}px)`);
    const apply = () => Object.keys(this.panels).forEach(side => this.setCollapsed(side, media.matches));
    media.addEventListener('change', apply);
    apply();

    document.addEventListener('keydown', (e) => {
      if (!e.altKey || window.innerWidth > this.breakpoint) return;
      if (e.key.toLowerCase() === 'l') { e.preventDefault(); this.togglePanel('left'); }
      if (e.key.toLowerCase() === 'r') { e.preventDefault(); this.togglePanel('right'); }
    });
  }

  togglePanel(side) {
    this.setCollapsed(side, !this.panels[side].collapsed);
  }

  setCollapsed(side, collapsed) {
    const panel = this.panels[side];
    if (!panel.element) return;
    panel.collapsed = collapsed;
    panel.element.classList.toggle('collapsed', collapsed);
    panel.toggle?.setAttribute('aria-expanded', String(!collapsed));
    const svg = panel.toggle?.querySelector('svg');
    if (svg) {
      svg.innerHTML = collapsed
        ? '<polyline points="6 9 12 15 18 9"></polyline>'
        : '<polyline points="18 15 12 9 6 15"></polyline>';
    }
  }
}

/**
 * Gerenciador de Modais
 */
export class ModalManager {
  constructor() {
    this.modals = new Map();
    this.activeModal = null;
    this.lastFocused = null;
  }

  /**
   * Registra modal
   */
  register(id, element) {
    this.modals.set(id, element);
    this.setupModalEvents(id, element);
  }

  /**
   * Configura eventos do modal
   */
  setupModalEvents(id, modal) {
    const overlay = modal.closest('.modal-overlay');
    if (!overlay) return;

    // Fechar ao clicar no overlay
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        if (id !== 'chargen') this.close(id); // evita perder a criação sem querer
      }
    });

    // Botão de fechar
    const closeBtn = modal.querySelector('.modal-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.close(id));
    }

    // Trap focus
    modal.addEventListener('keydown', this.trapFocus.bind(this));
  }

  /**
   * Abre modal
   */
  open(id) {
    const modal = this.modals.get(id);
    if (!modal) return;

    const overlay = modal.closest('.modal-overlay');
    if (!overlay) return;

    this.lastFocused = document.activeElement;

    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    modal.setAttribute('aria-hidden', 'false');

    // Foco no primeiro elemento focável
    const focusable = modal.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (focusable) focusable.focus();

    this.activeModal = id;

    // Previne scroll do body
    document.body.style.overflow = 'hidden';
  }

  /**
   * Fecha modal
   */
  close(id) {
    const modal = this.modals.get(id);
    if (!modal) return;

    const overlay = modal.closest('.modal-overlay');
    if (!overlay) return;

    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
    modal.setAttribute('aria-hidden', 'true');

    this.activeModal = null;

    // Restaura scroll
    document.body.style.overflow = '';

    // Restaura foco
    if (this.lastFocused) {
      this.lastFocused.focus();
    }
  }

  /**
   * Fecha modal ativo
   */
  closeActive() {
    if (this.activeModal) {
      this.close(this.activeModal);
    }
  }

  /**
   * Trap focus dentro do modal
   */
  trapFocus(e) {
    if (e.key !== 'Tab') return;

    const modal = this.modals.get(this.activeModal);
    if (!modal) return;

    const focusable = modal.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /**
   * Verifica se modal está aberto
   */
  isOpen(id) {
    const modal = this.modals.get(id);
    if (!modal) return false;
    const overlay = modal.closest('.modal-overlay');
    return overlay?.classList.contains('active') ?? false;
  }
}

/**
 * Gerenciador de Toasts/Notificações
 */
export class ToastManager {
  constructor() {
    this.container = null;
    this.toasts = [];
    this.maxToasts = 5;
  }

  /**
   * Inicializa
   */
  init() {
    this.container = document.getElementById('toast-container');
  }

  /**
   * Mostra toast
   */
  show(message, type = 'info', duration = 4000) {
    if (!this.container) this.init();

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span class="toast-message"></span>
      <button class="toast-close" aria-label="Fechar">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    `;

    toast.querySelector('.toast-message').textContent = message;

    // Botão fechar
    toast.querySelector('.toast-close').addEventListener('click', () => this.remove(toast));

    // Adiciona ao container
    this.container.appendChild(toast);
    this.toasts.push(toast);

    // Limita quantidade
    if (this.toasts.length > this.maxToasts) {
      this.remove(this.toasts[0]);
    }

    // Auto remove
    setTimeout(() => this.remove(toast), duration);

    return toast;
  }

  /**
   * Remove toast
   */
  remove(toast) {
    const index = this.toasts.indexOf(toast);
    if (index !== -1) {
      this.toasts.splice(index, 1);
    }

    toast.style.animation = 'toastSlideIn 0.3s ease-in reverse';
    setTimeout(() => toast.remove(), 300);
  }

  /**
   * Métodos de conveniência
   */
  success(message, duration) { return this.show(message, 'success', duration); }
  warning(message, duration) { return this.show(message, 'warning', duration); }
  error(message, duration) { return this.show(message, 'error', duration); }
  info(message, duration) { return this.show(message, 'info', duration); }
}

/**
 * Gerenciador de Temas
 */
export class ThemeManager {
  constructor() {
    this.themes = [
      'horror', 'innsmouth', 'arkham', 'dunwich', 'kingsport', 'high-contrast'
    ];
    this.currentTheme = 'horror';
  }

  /**
   * Inicializa
   */
  init() {
    // Carrega tema salvo
    const saved = localStorage.getItem('lovecraft_rpg_theme');
    if (saved && this.themes.includes(saved)) {
      this.setTheme(saved);
    }

    // Detecta preferência do sistema
    if (window.matchMedia('(prefers-color-scheme: light)').matches) {
      // O tema horror já é escuro por padrão, não muda
    }
  }

  /**
   * Define tema
   */
  setTheme(theme) {
    if (!this.themes.includes(theme)) return false;

    document.documentElement.dataset.theme = theme;
    this.currentTheme = theme;
    localStorage.setItem('lovecraft_rpg_theme', theme);

    // Dispara evento
    window.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));

    return true;
  }

  /**
   * Obtém tema atual
   */
  getTheme() {
    return this.currentTheme;
  }

  /**
   * Lista temas disponíveis
   */
  getAvailableThemes() {
    return this.themes.map(id => ({
      id,
      name: this.getThemeName(id)
    }));
  }

  getThemeName(id) {
    const names = {
      horror: 'Horror (Padrão)',
      innsmouth: 'Innsmouth',
      arkham: 'Arkham',
      dunwich: 'Dunwich',
      kingsport: 'Kingsport',
      'high-contrast': 'Alto Contraste'
    };
    return names[id] || id;
  }
}

export default { PanelManager, ModalManager, ToastManager, ThemeManager };