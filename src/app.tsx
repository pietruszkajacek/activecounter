import React, { useState, useEffect } from "react";

import type { AccountCreated } from "@/interfaces/account-created";
import type { RemoteAccountsData } from "@/interfaces/remote-accounts-data";
import type { InitData } from "@/interfaces/init-data";
import type { NotificationsModalDialogType } from "@/interfaces/notifications-modal-dialog-type";
import type { DataKeyIDB } from "@/interfaces/datakey-idb";

import MainPage from "./main-page";
import SplashScreen from "./splash-screen";

import AccountsProviders from "./components/accounts-providers";
import StatsDataProviders from "./components/stats-data-providers ";
import InitDataProvider from "./components/init-data-provider";
import SettingsDialogModalProvider from "./components/settings-dialog-modal-provider";

import SettingsDialogModal from "./components/settings-dialog-modal";
import { default as Alert } from "./components/modal-dialog";

import { get, set, update } from "idb-keyval";
import { googleScriptRun } from "./lib/api";
import useMountedState from "./hooks/useMountedState";
import { PerPersonStatsDataReChartsWithStamp, StoresStatsDataReChartsWithStamp, UnitStatsDataReChartsWithStamp } from "@/interfaces/stats-data-recharts";

const version = "2.4.1";
const build = "548a4d6";

let didInit = false;
const demoProfileTokenKey = "demo-profile-token";

async function loadInitData(): Promise<InitData> {
  const request = (token: string | null) => new Promise<InitData>((resolve, reject) => {
    googleScriptRun<InitData>("init", resolve, reject, [token]);
  });

  const storedToken = (await get<string>(demoProfileTokenKey)) ?? null;
  const response = await request(storedToken);
  if (storedToken !== null || response.demoProfileToken === null) return response;

  const issuedToken = response.demoProfileToken;
  // Two tabs may request an initial profile, but only the first saved token wins.
  await update<string>(demoProfileTokenKey, token => token ?? issuedToken);
  const savedToken = await get<string>(demoProfileTokenKey);
  return savedToken !== undefined && savedToken !== issuedToken
    ? request(savedToken)
    : response;
}

type AlertProperties = {
  title: string;
  notification: string;
  notificationType: NotificationsModalDialogType;
  textButton: string;
};

const storeUnavailableAlert: AlertProperties = {
  title: "Nie udało się przygotować danych sklepu",
  notification: "Odśwież aplikację, aby spróbować ponownie.",
  notificationType: "Alert",
  textButton: "Odśwież",
};

function App() {
  const [initData, setInitData] = useState<InitData | undefined>(undefined);
  const [textInfo, setTextInfo] = useState<string>("");
  const [isSettingsDialogModalOpen, setIsSettingsDialogModalOpen] =
    useState(false);
  const [isStoreUnavailable, setIsStoreUnavailable] = useState(false);

  const [isAlertOpen, setIsAlertOpen] = useState(false);
  const [alertProperties, setAlertProperties] = useState<AlertProperties>({
    title: "Coś poszło nie tak...",
    notification: "",
    notificationType: "Alert",
    textButton: "Zamknij",
  });

  const [localAccounts, setLocalAccounts] = useState<
    AccountCreated[]>([]);
  const [remoteAccounts, setRemoteAccounts] = useState<
    RemoteAccountsData | undefined
  >(undefined);

  const [unitStatsData, setUnitStatsData] = useState<UnitStatsDataReChartsWithStamp>({
    accounts: { monthStatData: [], todayStatData: [], yearStatData: [] },
    groups: { monthStatData: [], todayStatData: [], yearStatData: [] },
    stamp: new Date().toJSON(),
  });

  const [storesStatsData, setStoresStatsData] = useState<StoresStatsDataReChartsWithStamp>({
    monthStatData: [],
    todayStatData: [],
    yearStatData: [],
    stamp: new Date().toJSON(),
  });

  const [perPersonStatsData, setPerPersonStatsData] = useState<PerPersonStatsDataReChartsWithStamp>({
    monthStatData: [],
    todayStatData: [],
    yearStatData: [],
    stamp: new Date().toJSON(),
  });

  const isMounted = useMountedState();

  useEffect(() => {
    if (!didInit) {
      didInit = true;
      loadInitData()
        .then((response) => {
          if (isMounted()) {
            get<DataKeyIDB>(response.userID)
              .then((key) => {
                if (key) {
                  if (key.needToVerifyData) {
                    google.script.run
                      .withSuccessHandler((savedTimes: number[]) => {
                        if (isMounted()) {
                          const confirmed = new Set(savedTimes);
                          const accounts = key.accounts.filter(({ time }) => !confirmed.has(Date.parse(time)));
                          set(response.userID, {
                            ...key,
                            accounts,
                            needToVerifyData: false,
                          })
                            .then(() => {
                              if (!isMounted()) return;
                              setLocalAccounts(accounts);
                              setInitData({
                                ...response,
                                storeID: key.store.nr,
                                storeName: key.store.name,
                                country: key.store.country,
                                consolidation: key.consolidation ?? response.consolidation,
                              });
                            })
                            .catch(() => {
                              setAlertProperties({
                                ...alertProperties,
                                notification:
                                  "Failed to update IDB-Keyvals...",
                              });
                              setIsAlertOpen(true);
                            });
                        }
                      })
                      .withFailureHandler((error: Error | string) => {
                        if (isMounted()) {
                          setAlertProperties({
                            ...alertProperties,
                            notification: typeof error === "object" ? error.message : error,
                          });
                          setIsAlertOpen(true);
                        }
                      })
                      .getSavedAccountTimes(
                        JSON.stringify(key.accounts),
                        key.store,
                        response.demoProfileToken
                      );

                    setTextInfo("Weryfikacja danych...");
                  } else {
                    setLocalAccounts(key.accounts);
                    setInitData({
                      ...response,
                      storeID: key.store.nr,
                      storeName: key.store.name,
                      country: key.store.country,
                      consolidation: key.consolidation ? key.consolidation : response.consolidation
                    });
                  }
                } else {
                  // first launch of the application...
                  set(response.userID, {
                    accounts: [],
                    store: {
                      nr: response.storeID,
                      name: response.storeName,
                      country: response.country,
                    },
                    needToVerifyData: false,
                    consolidation: response.consolidation,
                  })
                    .then(() => {
                      setInitData({
                        ...response,
                      });
                      setLocalAccounts([]);
                      setIsSettingsDialogModalOpen(true);
                      // setisConsolidationModalOpen(true);
                      // setisUnitAssignmentModalOpen(true);
                    })
                    .catch(() => {
                      setAlertProperties({
                        ...alertProperties,
                        notification: "Failed to store IDB-Keyvals...",
                      });
                      setIsAlertOpen(true);
                    });
                }
              })
              .catch(() => {
                setAlertProperties({
                  ...alertProperties,
                  notification: "Failed to read IDB-Keyvals...",
                });
                setIsAlertOpen(true);
              });
          }
        })
        .catch((error: Error | string) => {
          if (isMounted()) {
            setAlertProperties({
              ...alertProperties,
              notification: typeof error === "object" ? error.message : error,
            });
            setIsAlertOpen(true);
          }
        });

      setTextInfo("Inicjalizuję aplikację...");
    }
  }, []);

  // const [isRestartingApp, setIsRestartingApp] = useState(false);

  function reLoad() {
    google.script.run
      .withSuccessHandler(function (url) {
        window.open(url, "_top");
      })
      .getScriptURL();
  }

  function closeAlert() {
    setIsAlertOpen(false);
    setTimeout(() => {
      reLoad();
    }, 0);
  }

  return (
    <>
      {!initData && (
        <SplashScreen version={version} build={build} text={textInfo} />
      )}
      {initData && (
        <InitDataProvider initData={initData} setInitData={setInitData}>
          <AccountsProviders
            localAccounts={localAccounts}
            setLocalAccounts={setLocalAccounts}
            remoteAccounts={remoteAccounts}
            setRemoteAccounts={setRemoteAccounts}
          >
            <StatsDataProviders
              unitStatsData={unitStatsData}
              setUnitStatsData={setUnitStatsData}
              storesStatsData={storesStatsData}
              setStoresStatsData={setStoresStatsData}
              perPersonStatsData={perPersonStatsData}
              setPerPersonStatsData={setPerPersonStatsData}
            >
              <SettingsDialogModalProvider
                isSettingsDialogModalOpen={isSettingsDialogModalOpen}
                setIsSettingsDialogModalOpen={setIsSettingsDialogModalOpen}
              >
                <MainPage
                  isStoreUnavailable={isStoreUnavailable}
                  onStoreUnavailable={() => setIsStoreUnavailable(true)}
                />
                {!isStoreUnavailable && (
                  <SettingsDialogModal key={isSettingsDialogModalOpen ? "open" : "close"} />
                )}
              </SettingsDialogModalProvider>
            </StatsDataProviders>
          </AccountsProviders>
        </InitDataProvider>
      )}
      <Alert
        openModal={isAlertOpen || isStoreUnavailable}
        dismissible={!isStoreUnavailable}
        closeModal={isStoreUnavailable ? reLoad : closeAlert}
        {...(isStoreUnavailable ? storeUnavailableAlert : alertProperties)}
      />
    </>
  );
}

export default App;
