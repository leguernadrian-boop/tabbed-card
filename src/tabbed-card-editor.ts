import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "custom-card-helpers";
import type { TabbedCardConfig } from "./tabbed-card";

/**
 * Visual editor: tab labels/icons, default tab and remember-tab option.
 * The card inside each tab is still configured in YAML (the editor says so
 * and never drops existing card configs).
 */
@customElement("tabbed-card-editor")
export class TabbedCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: TabbedCardConfig;

  public setConfig(config: TabbedCardConfig): void {
    this._config = config;
  }

  private _fire(config: TabbedCardConfig) {
    this._config = config;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _updateTab(index: number, key: "label" | "icon", value: string) {
    if (!this._config) return;
    const tabs = this._config.tabs.map((tab, i) =>
      i === index
        ? {
            ...tab,
            attributes: {
              ...tab.attributes,
              [key]: value || undefined,
            },
          }
        : tab,
    );
    this._fire({ ...this._config, tabs });
  }

  private _updateOptions(patch: Partial<TabbedCardConfig["options"]>) {
    if (!this._config) return;
    this._fire({
      ...this._config,
      options: { ...this._config.options, ...patch },
    });
  }

  render() {
    if (!this._config) return nothing;
    const options = this._config.options ?? {};
    return html`
      <div class="editor">
        ${this._config.tabs.map(
          (tab, index) => html`
            <fieldset>
              <legend>Tab ${index + 1} (${tab.card?.type ?? "card"})</legend>
              <label>
                Label
                <input
                  .value=${tab.attributes?.label ?? ""}
                  @change=${(ev: Event) =>
                    this._updateTab(
                      index,
                      "label",
                      (ev.target as HTMLInputElement).value,
                    )}
                />
              </label>
              <label>
                Icon (e.g. mdi:fire)
                <input
                  .value=${tab.attributes?.icon ?? ""}
                  @change=${(ev: Event) =>
                    this._updateTab(
                      index,
                      "icon",
                      (ev.target as HTMLInputElement).value,
                    )}
                />
              </label>
            </fieldset>
          `,
        )}
        <label>
          Default tab (0-based)
          <input
            type="number"
            min="0"
            max=${this._config.tabs.length - 1}
            .value=${String(options.defaultTabIndex ?? 0)}
            @change=${(ev: Event) =>
              this._updateOptions({
                defaultTabIndex: Number(
                  (ev.target as HTMLInputElement).value,
                ),
              })}
          />
        </label>
        <label>
          Style
          <select
            .value=${options.style ?? "default"}
            @change=${(ev: Event) =>
              this._updateOptions({
                style: (ev.target as HTMLSelectElement).value as
                  | "default"
                  | "mushroom",
              })}
          >
            <option value="default">Default</option>
            <option value="mushroom">Mushroom</option>
          </select>
        </label>
        <label class="check">
          <input
            type="checkbox"
            .checked=${!!options.rememberTab}
            @change=${(ev: Event) =>
              this._updateOptions({
                rememberTab: (ev.target as HTMLInputElement).checked,
              })}
          />
          Remember the last active tab
        </label>
        <p class="note">
          The card inside each tab is configured in YAML. Switch to the code
          editor to add, remove or change tabs' cards — nothing is lost by
          using this editor.
        </p>
      </div>
    `;
  }

  static styles = css`
    .editor {
      display: flex;
      flex-direction: column;
      gap: 12px;
      color: var(--primary-text-color);
    }
    fieldset {
      border: 1px solid var(--divider-color);
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    label {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 14px;
    }
    label.check {
      flex-direction: row;
      align-items: center;
      gap: 8px;
    }
    input,
    select {
      padding: 8px;
      border-radius: 6px;
      border: 1px solid var(--divider-color);
      background: var(--card-background-color);
      color: var(--primary-text-color);
    }
    .note {
      font-size: 13px;
      color: var(--secondary-text-color);
      margin: 0;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "tabbed-card-editor": TabbedCardEditor;
  }
}
