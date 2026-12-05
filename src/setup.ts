export {};

function installStatsTriggers_() {
  const handlers = [
    "makeStoresStatsData_",
    "makePerPersonStatsData_",
    "generateDemoAccounts_",
  ];
  const existing = ScriptApp.getProjectTriggers();

  for (const handler of handlers) {
    const alreadyInstalled = existing.some(trigger =>
      trigger.getHandlerFunction() === handler &&
      trigger.getEventType() === ScriptApp.EventType.CLOCK
    );

    if (!alreadyInstalled) {
      ScriptApp.newTrigger(handler).timeBased().everyMinutes(5).create();
    }
  }
}

global.installStatsTriggers_ = installStatsTriggers_;
