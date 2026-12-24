const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);

/**
 * The settings a till was saved with, its layout (`layoutDocument`) included, as the editor
 * and a new licence expect them. The licence keeps them whole in `configuration.rawConfig`;
 * the columns beside it are a part of them only. Old copies hold that row inside another
 * one, so it is opened as deep as it goes. Same code in frontend/src/lib/savedConfiguration.ts.
 */
export function savedConfiguration(licence) {
  const open = (row) => {
    if (!isObject(row)) return {};
    // eslint-disable-next-line no-unused-vars -- the row's own ids are left out
    const { id, licenseId, rawConfig, ...own } = row;
    const inner = isObject(rawConfig) && isObject(rawConfig.configuration) ? rawConfig.configuration : rawConfig;
    const filled = Object.fromEntries(Object.entries(own).filter(([, value]) => value !== null));
    return { ...open(inner), ...filled };
  };
  const row = licence?.configuration;
  if (!isObject(row) || !isObject(row.rawConfig)) return open(row);
  const { rawConfig, ...columns } = row;
  // The snapshot is the latest word; a column only fills what it lacks.
  return { ...open(columns), ...open(isObject(rawConfig.configuration) ? rawConfig.configuration : rawConfig) };
}
