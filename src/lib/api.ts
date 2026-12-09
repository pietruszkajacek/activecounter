import { missingStoreTemplateError } from "@/consts/constants";

export function getMissingStoreTemplateMessage(error: Error | string): string | undefined {
  const message = typeof error === "string" ? error : error?.message;
  if (!message) return undefined;

  const start = message.indexOf(missingStoreTemplateError);
  return start < 0 ? undefined : message.slice(start);
}

export const googleScriptRun = <resType>(
  fnName: string,
  success: (response: resType) => void,
  failure: (error: Error) => void,
  params: unknown[]
) => {
  google.script.run
    .withSuccessHandler(success)
    .withFailureHandler(failure)[fnName](...params);
};
