import { isOperationActive } from "../../../shared/operation.js";
import { Part } from "../../app/state.js";
import { PaceRules } from "../../core/config.js";
import { actionsPerHour } from "../../manager/rate-limiter.js";
import { isFocused } from "../render.js";
import { TEXT } from "../texts.js";

const SETTING_BOUNDS = Object.freeze({
  minDelayS: [PaceRules.MIN_DELAY_S, PaceRules.MAX_DELAY_S],
  maxDelayS: [PaceRules.MIN_DELAY_S, PaceRules.MAX_DELAY_S],
  hourlyLimit: [PaceRules.MIN_HOURLY_LIMIT, PaceRules.MAX_HOURLY_LIMIT],
  dailyLimit: [PaceRules.MIN_DAILY_LIMIT, PaceRules.MAX_DAILY_LIMIT],
});

/**
 * Ajustes: pace of the actions (always kept inside PaceRules), the automatic protections,
 * the official API note and the saved data.
 * A running operation uses the new pace from its next wait on.
 */
export class SettingsView {
  parts = new Set([Part.SETTINGS, Part.ACTION_LOG, Part.OPERATION, Part.LOADING]);
  #state;
  #panel;
  #loader;
  #el;

  /** @param {HTMLElement} section */
  constructor(section, { state, panel, loader }) {
    this.#state = state;
    this.#panel = panel;
    this.#loader = loader;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      inputs: [...section.querySelectorAll("[data-setting]")],
      speed: $("[data-settings-speed]"),
      quota: $("[data-settings-quota]"),
      clear: $('[data-action="clear-data"]'),
    };
    $("[data-settings-hint]").textContent = TEXT.settingsHint(PaceRules);

    for (const input of this.#el.inputs) {
      const key = input.dataset.setting;
      [input.min, input.max] = SETTING_BOUNDS[key].map(String);
      input.addEventListener("change", async () => {
        await this.#state.updateSettings({ [key]: input.value });
        input.value = String(this.#state.settings[key]); // shows the value kept inside the bounds
      });
    }
    section.addEventListener("click", (event) => {
      if (event.target.closest('[data-action="clear-data"]')) this.#clearData();
    });
  }

  render() {
    const { settings } = this.#state;
    for (const input of this.#el.inputs) {
      if (!isFocused(input)) input.value = String(settings[input.dataset.setting]);
    }
    this.#el.speed.textContent = TEXT.speed(actionsPerHour(settings));
    this.#el.quota.textContent = TEXT.quota(this.#state.actionsLast24h(), settings.dailyLimit);
    this.#el.clear.disabled = this.#busy();
  }

  #busy() {
    return isOperationActive(this.#state.operation) || this.#loader.running;
  }

  async #clearData() {
    if (this.#busy()) {
      this.#panel.setStatus(TEXT.clearDataBlocked);
      return;
    }
    if (!(await this.#panel.confirm(TEXT.confirmClearData))) return;
    await this.#state.clearData();
    this.#panel.setStatus(TEXT.dataCleared);
  }
}
