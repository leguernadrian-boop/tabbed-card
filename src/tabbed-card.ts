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
    this.selectedTabIndex = ev.detail.index;
    if (this._config?.options?.rememberTab) {
      try {
        localStorage.setItem(
          this._storageKey(this._config),
          String(ev.detail.index),
        );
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
    return html`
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
