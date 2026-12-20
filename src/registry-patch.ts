/**
 * Home Assistant and other custom cards may already have registered the
 * bundled mwc-* elements (or this card itself, when the resource is loaded
 * twice). Redefining a custom element throws
 * "Failed to execute 'define' on 'CustomElementRegistry'", which used to
 * break the whole card. Guard those definitions instead.
 */
const GUARDED_PREFIXES = ["mwc-", "tabbed-card"];

const originalDefine = customElements.define.bind(customElements);
customElements.define = function (
  tagName: string,
  ctor: CustomElementConstructor,
  options?: ElementDefinitionOptions,
) {
  if (
    GUARDED_PREFIXES.some((prefix) => tagName.startsWith(prefix)) &&
    customElements.get(tagName)
  ) {
    return;
  }
  originalDefine(tagName, ctor, options);
};
