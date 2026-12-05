/* eslint-disable no-var */
import type * as Backend from "../src/main";

declare global {
  var doGet: typeof Backend.doGet;
  var saveLocalAccounts: typeof Backend.saveLocalAccounts;
  var init: typeof Backend.init;
  var getUnitTabStatsData: typeof Backend.getUnitTabStatsData;
  var getStoresTabStatsData: typeof Backend.getStoresTabStatsData;
  var getPerPersonTabStatsData: typeof Backend.getPerPersonTabStatsData;
  var getIndividualUnitStatsData: typeof Backend.getIndividualUnitStatsData;
  var finalizingUploadAccountsRequest: typeof Backend.finalizingUploadAccountsRequest;
  var getScriptURL: typeof Backend.getScriptURL;
  var getIndividualTabStatsData: typeof Backend.getIndividualTabStatsData;

  var makeStoresStatsData_: typeof Backend.makeStoresStatsData_;
  var makePerPersonStatsData_: typeof Backend.makePerPersonStatsData_;
  var generateDemoAccounts_: typeof Backend.generateDemoAccounts_;
  var installStatsTriggers_: () => void;

  var getUserStatsData: typeof Backend.getUserStatsData;
  var getStatsData: typeof Backend.getStatsData;
  var getStoresStatsData: typeof Backend.getStoresStatsData;
  var getPerPersonStatsData: typeof Backend.getPerPersonStatsData;
  var getUserUnitStatsData: typeof Backend.getUserUnitStatsData;

  var convertSheets: typeof Backend.convertSheets;
}
