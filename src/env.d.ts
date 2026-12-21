// Values from the .env file, inlined at build time by react-native-dotenv (see babel.config.js).
// The FITPILOT_ prefix keeps unrelated system environment variables (such as NVIDIA_API_KEY)
// from overriding what's in .env.
declare module '@env' {
  export const FITPILOT_NVIDIA_API_KEY: string | undefined;
  export const FITPILOT_NVIDIA_MODEL: string | undefined;
}
