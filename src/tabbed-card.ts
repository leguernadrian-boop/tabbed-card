import { LitElement, html, css, PropertyValueMap, nothing } from "lit";
import { customElement, state, property } from "lit/decorators.js";
import { styleMap } from "lit/directives/style-map.js";
import { ifDefined } from "lit/directives/if-defined.js";
import type {
  HomeAssistant,
  LovelaceCard,
  LovelaceCardConfig,
  LovelaceCardEditor,
} from "custom-card-helpers";
import "./registry-patch";
import "./tabbed-card-editor";
import "@material/mwc-tab-bar";
import "@material/mwc-tab";

interface MwcTabBarEvent extends Event {
  detail: { index: number };
}

export interface TabAttributes {
  label?: string;
  icon?: string;
  isFadingIndicator?: boolean;
  minWidth?: boolean;
  isMinWidthIndicator?: boolean;
  stacked?: boolean;
}

export interface TabConfig {
  styles?: Record<string, string>;
  attributes?: TabAttributes;
  card: LovelaceCardConfig;
}

export interface TabbedCardConfig extends LovelaceCardConfig {
  options?: {
    defaultTabIndex?: number;
    /** Remember the last active tab across reloads (localStorage). */
    rememberTab?: boolean;
    /** Custom localStorage key when several tabbed cards share a view. */
    storageKey?: string;
    /**
     * Tab bar style. "default" is the Material tab bar; "mushroom"
     * matches the Mushroom Cards look (pill tabs, icon circles).
     */
    style?: "default" | "mushroom";
  };
  styles?: Record<string, string>;
  attributes?: TabAttributes;
  tabs: TabConfig[];
}

interface Tab {
  styles?: Record<string, string>;
  attributes: TabAttributes;
  config: LovelaceCardConfig;
  card: LovelaceCard;
}

@customElement("tabbed-card")
export class TabbedCard extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @state() protected selectedTabIndex = 0;
  @state() private _config?: TabbedCardConfig;
  @state() private _tabs: Tab[] = [];
  private _helpers?: any;
  private _styles: Record<string, string> = {
    "--mdc-theme-primary": "var(--primary-text-color)",
    "--mdc-tab-text-label-color-default":
      "rgba(var(--rgb-primary-text-color), 0.8)",
    "--mdc-tab-color-default": "rgba(var(--rgb-primary-text-color), 0.7)",
    "--mdc-typography-button-font-size": "14px",
  };

  static async getConfigElement(): Promise<LovelaceCardEditor> {
    return document.createElement("tabbed-card-editor") as LovelaceCardEditor;
  }

  static getStubConfig(): TabbedCardConfig {
    return {
      type: "custom:tabbed-card",
      options: {},
      tabs: [
        {
          card: { type: "entity", entity: "sun.sun" },
          attributes: { label: "Sun", icon: "mdi:white-balance-sunny" },
        },
      ],
    };
  }

  public setConfig(config: TabbedCardConfig) {
    if (!config?.tabs?.length) {
      throw new Error("Tabbed Card: at least one tab is required.");
    }
    this._config = config;
    this._styles = { ...this._styles, ...config.styles };
    this.selectedTabIndex = this._initialTabIndex(config);
    void this._loadHelpersAndCreateTabs();
  }

  private _initialTabIndex(config: TabbedCardConfig): number {
    let index = config.options?.defaultTabIndex ?? 0;
    if (config.options?.rememberTab) {
      try {
        const saved = Number(localStorage.getItem(this._storageKey(config)));
        if (Number.isInteger(saved)) index = saved;
      } catch {
        /* storage unavailable */
      }
    }
    return Math.min(Math.max(index, 0), config.tabs.length - 1);
  }

  private _storageKey(config: TabbedCardConfig): string {
    if (config.options?.storageKey) {
      return `tabbed-card:${config.options.storageKey}`;
    }
    const fingerprint = config.tabs
      .map((t) => t.attributes?.label ?? t.card?.type ?? "")
      .join("|");
    return `tabbed-card:${location.pathname}:${fingerprint}`;
  }

  private async _loadHelpersAndCreateTabs() {
    this._helpers ??= await (window as any).loadCardHelpers();
    if (!this._config) return;
    this._tabs = await Promise.all(
      this._config.tabs.map(async (tab) => ({
        styles: tab.styles,
        attributes: { ...this._config?.attributes, ...tab.attributes },
        config: tab.card,
        card: await this._createCard(tab.card),
      })),
    );
  }

  private async _createCard(
    cardConfig: LovelaceCardConfig,
  ): Promise<LovelaceCard> {
    const cardElement = await this._helpers.createCardElement(cardConfig);
    cardElement.hass = this.hass;
    cardElement.addEventListener(
      "ll-rebuild",
      (ev: Event) => {
        ev.stopPropagation();
        void this._rebuildCard(cardElement, cardConfig);
      },
      { once: true },
    );
    return cardElement;
  }

  private async _rebuildCard(
    cardElement: LovelaceCard,
    cardConfig: LovelaceCardConfig,
  ) {
    const newCardElement = await this._createCard(cardConfig);
    const index = this._tabs.findIndex((tab) => tab.card === cardElement);
    if (index >= 0) {
      this._tabs = this._tabs.map((tab, i) =>
        i === index ? { ...tab, card: newCardElement } : tab,
      );
    } else {
      cardElement.replaceWith(newCardElement);
    }
  }

  protected willUpdate(changed: PropertyValueMap<any>): void {
    if (changed.has("hass")) {
      this._tabs.forEach((tab) => (tab.card.hass = this.hass));
    }
  }

  private _onTabActivated(ev: MwcTabBarEvent) {
    this._selectTab(ev.detail.index);
  }

  private _selectTab(index: number) {
    this.selectedTabIndex = index;
    if (this._config?.options?.rememberTab) {
      try {
        localStorage.setItem(this._storageKey(this._config), String(index));
      } catch {
        /* storage unavailable */
      }
    }
    // Cards that were hidden (map, picture-glance…) may need a resize
    // nudge once they become visible again.
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
  }

  public getCardSize(): number {
    const active = this._tabs[this.selectedTabIndex]?.card as any;
    return (active?.getCardSize?.() ?? 3) + 1;
  }

  render() {
    if (!this.hass || !this._config || !this._tabs.length) {
      return html``;
    }
    const mushroom = this._config.options?.style === "mushroom";
    return html`
      ${mushroom
        ? html`
            <nav
              class="mushroom-tabs"
              role="tablist"
              style=${styleMap(this._config.styles ?? {})}
            >
              ${this._tabs.map(
                (tab, index) => html`
                  <button
                    class="mushroom-tab ${index === this.selectedTabIndex
                      ? "active"
                      : ""}"
                    role="tab"
                    aria-selected=${index === this.selectedTabIndex}
                    style=${ifDefined(
                      tab.styles ? styleMap(tab.styles) : undefined,
                    )}
                    @click=${() => this._selectTab(index)}
                  >
                    ${tab.attributes.icon
                      ? html`<span class="mushroom-icon">
                          <ha-icon icon=${tab.attributes.icon}></ha-icon>
                        </span>`
                      : nothing}
                    ${tab.attributes.label
                      ? html`<span class="mushroom-label"
                          >${tab.attributes.label}</span
                        >`
                      : nothing}
                  </button>
                `,
              )}
            </nav>
          `
        : html`
      <mwc-tab-bar
        @MDCTabBar:activated=${this._onTabActivated}
        style=${styleMap(this._styles)}
        activeIndex=${this.selectedTabIndex}
      >
        ${this._tabs.map(
          (tab) => html`
            <mwc-tab
              style=${ifDefined(
                tab.styles ? styleMap(tab.styles) : undefined,
              )}
              label=${tab.attributes.label ?? nothing}
              ?hasImageIcon=${!!tab.attributes.icon}
              ?isFadingIndicator=${tab.attributes.isFadingIndicator}
              ?minWidth=${tab.attributes.minWidth}
              ?isMinWidthIndicator=${tab.attributes.isMinWidthIndicator}
              ?stacked=${tab.attributes.stacked}
            >
              ${tab.attributes.icon
                ? html`<ha-icon
                    slot="icon"
                    icon=${tab.attributes.icon}
                  ></ha-icon>`
                : nothing}
            </mwc-tab>
          `,
        )}
      </mwc-tab-bar>
          `}
      <section>
        ${this._tabs.map(
          (tab, index) => html`
            <article ?hidden=${index !== this.selectedTabIndex}>
              ${tab.card}
            </article>
          `,
        )}
      </section>
    `;
  }

  static styles = css`
    article[hidden] {
      display: none;
    }

    /* --- Mushroom style (options.style: mushroom) --- */
    .mushroom-tabs {
      display: flex;
      gap: var(--mush-spacing, 12px);
      padding: var(--mush-card-padding, 12px);
      overflow-x: auto;
      scrollbar-width: none;
      font-family: var(--mush-card-primary-font-family, inherit);
    }
    .mushroom-tabs::-webkit-scrollbar {
      display: none;
    }
    .mushroom-tab {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex: 0 0 auto;
      padding: 6px 14px 6px 6px;
      border: none;
      border-radius: var(--mush-control-border-radius, 999px);
      background: var(
        --mush-chip-background,
        rgba(var(--rgb-primary-text-color), 0.05)
      );
      color: var(--secondary-text-color);
      font: inherit;
      font-size: var(--mush-card-primary-font-size, 14px);
      font-weight: var(--mush-card-primary-font-weight, 500);
      cursor: pointer;
      transition:
        background-color 0.2s ease,
        color 0.2s ease,
        box-shadow 0.2s ease;
      -webkit-tap-highlight-color: transparent;
    }
    .mushroom-tab:not(:has(.mushroom-icon)) {
      padding-left: 14px;
    }
    .mushroom-tab:hover {
      color: var(--primary-text-color);
      background: rgba(var(--rgb-primary-color), 0.12);
    }
    .mushroom-tab:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: 2px;
    }
    .mushroom-tab.active {
      background: rgba(var(--rgb-primary-color), 0.18);
      color: var(--primary-text-color);
      box-shadow: inset 0 0 0 1px rgba(var(--rgb-primary-color), 0.35);
    }
    .mushroom-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--mush-icon-size, 36px);
      height: var(--mush-icon-size, 36px);
      border-radius: var(--mush-icon-border-radius, 50%);
      background: rgba(var(--rgb-primary-text-color), 0.08);
      color: var(--secondary-text-color);
      transition:
        background-color 0.2s ease,
        color 0.2s ease;
      --mdc-icon-size: var(--mush-icon-symbol-size, 20px);
    }
    .mushroom-tab.active .mushroom-icon {
      background: rgba(var(--rgb-primary-color), 0.25);
      color: var(--primary-color);
    }
    .mushroom-label {
      white-space: nowrap;
      line-height: 1.2;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "tabbed-card": TabbedCard;
  }
}

(window as any).customCards = (window as any).customCards || [];
if (
  !(window as any).customCards.some((c: any) => c.type === "tabbed-card")
) {
  (window as any).customCards.push({
    type: "tabbed-card",
    name: "Tabbed Card",
    description: "A tabbed card of cards.",
    preview: true,
  });
}
