export class LocalConfigurationError extends Error {
  constructor(name, detail = '尚未配置') {
    super(`${name} ${detail}；请在项目 .env.local 或进程环境中配置`);
    this.name = 'LocalConfigurationError';
  }
}

export function requiredLocalSetting(name, settings = process.env) {
  const value = settings[name];
  if (typeof value !== 'string' || !value.trim() || /[\r\n\0]/.test(value)) {
    throw new LocalConfigurationError(name);
  }
  return value;
}
