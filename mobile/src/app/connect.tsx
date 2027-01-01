import { useLanguage, useT } from "@/i18n/provider";
import { LanguageControl } from "@/i18n/language-control";
import { useMutation } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Device from "expo-device";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { ApiError, request, SignedOutError } from "@/api/client";
import { carList, pairClaim, pairStatus } from "@/api/responses";
import { rememberCar } from "@/car/car-provider";
import { Button } from "@/components/button";
import { launchFrame, launchMarkSize } from "@/components/launch-frame";
import { Panel } from "@/components/panel";
import { StatusBarStrip, screenPadding } from "@/components/screen";
import { TeslaMark } from "@/components/tesla-mark";
import { Text } from "@/components/text";
import { useConnectionState } from "@/connection/connection-provider";
import { pairingOf, pairingOfLink, type Pairing } from "@/connection/server";
import { space } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

const demoUrl = "https://mytesla.chele.bi";
const pollMs = 2_000;

type Waiting = {
  url: string;
  token: string;
  check: string;
  carId: number | null;
  account: string;
};

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

function WaitingPanel({
  waiting,
  onCancel,
}: {
  waiting: Waiting;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <Panel title={t("Allow this phone on the web")}>
      <View style={styles.waiting}>
        <TeslaMark size={36} kind="breathe" />
        <Text
          variant="display"
          accessibilityLabel={t(
            "Check number {0}",
            waiting.check.split("").join(" "),
          )}
          style={styles.check}
        >
          {waiting.check}
        </Text>
      </View>
      <Text>
        {t(
          "The page with the code now asks whether to allow this phone. Press Allow there only if it shows {0}, to sign in as {1}.",
          waiting.check,
          waiting.account,
        )}
      </Text>
      <Text variant="caption">{hostOf(waiting.url)}</Text>
      <Button label={t("Cancel")} kind="secondary" onPress={onCancel} />
    </Panel>
  );
}

function LinkPanel({
  pairing,
  busy,
  onConnect,
  onCancel,
}: {
  pairing: Pairing;
  busy: boolean;
  onConnect: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <Panel title={t("Sign in from the code")}>
      <Text>
        {t(
          "The camera opened a My Tesla code for {0}. Connect only if you scanned it on your own screen. The page then asks you to allow this phone.",
          hostOf(pairing.url),
        )}
      </Text>
      <Button
        label={t("Connect")}
        busy={busy}
        disabled={busy}
        onPress={onConnect}
      />
      <Button
        label={t("Cancel")}
        kind="secondary"
        disabled={busy}
        onPress={onCancel}
      />
    </Panel>
  );
}

export default function ConnectScreen() {
  const t = useT();
  const { language } = useLanguage();
  const { save } = useConnectionState();
  const fromLink = pairingOfLink(useLocalSearchParams());
  const [doneCode, setDoneCode] = useState<string | null>(null);
  const linked = fromLink && fromLink.code !== doneCode ? fromLink : null;
  const [problem, setProblem] = useState<{
    text: string;
    language: typeof language;
  } | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [, requestCamera] = useCameraPermissions();
  const scanning = useRef(false);

  const claim = useMutation({
    mutationFn: async (pairing: Pairing): Promise<Waiting> => {
      const answer = pairClaim(
        await request({ url: pairing.url, token: null }, "/api/app/pair", {
          method: "POST",
          body: {
            code: pairing.code,
            name: Device.deviceName ?? Device.modelName ?? "Phone",
            platform: Platform.OS,
          },
        }),
      );
      if (!answer)
        throw new ApiError(t("The server is not a My Tesla server."));
      return {
        url: pairing.url,
        token: answer.token,
        check: answer.check,
        carId: pairing.carId,
        account: answer.user.name,
      };
    },
    onSuccess: (next, pairing) => {
      setDoneCode(pairing.code);
      setWaiting(next);
    },
    onError: (error) => setProblem({ text: error.message, language }),
  });
  const { mutate: claimCode } = claim;

  const demo = useMutation({
    mutationFn: async () => {
      const connection = { url: demoUrl, token: null };
      if (!carList(await request(connection, "/api/cars.json"))) {
        throw new ApiError(t("The demo did not answer."));
      }
      await save(connection);
    },
    onError: (error) => setProblem({ text: error.message, language }),
  });

  useEffect(() => {
    const subscription = CameraView.onModernBarcodeScanned(({ data }) => {
      if (!scanning.current) return;
      scanning.current = false;
      if (Platform.OS === "ios") CameraView.dismissScanner().catch(() => null);
      const pairing = pairingOf(data);
      if (!pairing) {
        setProblem({
          text: t(
            "This code is not from My Tesla. On the web, open Settings, then Mobile app, and press Pair a phone.",
          ),
          language,
        });
        return;
      }
      claimCode(pairing);
    });
    return () => subscription.remove();
  }, [claimCode, t, language]);

  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const status = pairStatus(
          await request(
            { url: waiting.url, token: waiting.token },
            "/api/app/pair/status",
          ),
        );
        if (!stopped && status?.status === "active") {
          stopped = true;
          if (waiting.carId !== null) await rememberCar(waiting.carId);
          await save({ url: waiting.url, token: waiting.token });
        }
      } catch (error) {
        if (!stopped && error instanceof SignedOutError) {
          stopped = true;
          setWaiting(null);
          setProblem({ text: error.message, language });
        }
      }
      if (!stopped) timer = setTimeout(check, pollMs);
    };
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting, save, language]);

  const scan = async () => {
    setProblem(null);
    if (Platform.OS === "ios" && !(await requestCamera()).granted) {
      setProblem({
        text: t("Allow the camera for My Tesla in the phone settings."),
        language,
      });
      return;
    }
    scanning.current = true;
    try {
      await CameraView.launchScanner({ barcodeTypes: ["qr"] });
    } catch {
      scanning.current = false;
      setProblem({ text: t("This phone cannot scan codes."), language });
    }
  };

  const busy = claim.isPending || demo.isPending;
  const start = !waiting && !linked;
  const palette = usePalette();
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useSafeAreaFrame();
  const frame = launchFrame(height, space.lg);
  const problemText =
    problem && problem.language === language ? (
      <Text variant="label" tone="destructive" style={styles.centered}>
        {problem.text}
      </Text>
    ) : null;
  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        alwaysBounceVertical={false}
        contentContainerStyle={[
          styles.content,
          start ? styles.start : styles.panelState,
          {
            paddingTop: start ? frame.contentTop : top + space.xl,
            paddingBottom: bottom + space.lg,
          },
        ]}
      >
        {start ? (
          <>
            <View
              pointerEvents="none"
              style={[styles.mark, { top: frame.markTop }]}
            >
              <TeslaMark size={launchMarkSize} kind="still" />
            </View>
            <View style={[styles.column, styles.heading]}>
              <Text
                variant="title"
                accessibilityRole="header"
                style={styles.centered}
              >
                {t("My Tesla")}
              </Text>
              <Text variant="label" style={styles.centered}>
                {t(
                  "Sign in to the My Tesla server that reads your TeslaMate data.",
                )}
              </Text>
            </View>
            <View style={[styles.column, styles.actions]}>
              <LanguageControl />
              {problemText}
              <Button
                label={t("Scan the code")}
                busy={claim.isPending}
                disabled={busy}
                onPress={scan}
              />
              <Button
                label={t("Open the demo")}
                kind="secondary"
                busy={demo.isPending}
                disabled={busy}
                onPress={() => {
                  setProblem(null);
                  demo.mutate();
                }}
              />
              <Text variant="caption" style={styles.centered}>
                {t(
                  "To get the code, open Settings on the web, then Mobile app, and press Pair a phone.",
                )}
              </Text>
            </View>
          </>
        ) : (
          <View style={[styles.column, styles.actions]}>
            {waiting ? (
              <WaitingPanel
                waiting={waiting}
                onCancel={() => setWaiting(null)}
              />
            ) : linked ? (
              <LinkPanel
                pairing={linked}
                busy={claim.isPending}
                onConnect={() => {
                  setProblem(null);
                  claimCode(linked);
                }}
                onCancel={() => setDoneCode(linked.code)}
              />
            ) : null}
            {problemText}
          </View>
        )}
      </ScrollView>
      <StatusBarStrip />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: screenPadding,
    gap: space.xl,
  },
  start: { justifyContent: "space-between" },
  panelState: { justifyContent: "center" },
  mark: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  column: { width: "100%", maxWidth: 480, alignSelf: "center" },
  heading: { gap: space.sm },
  actions: { gap: space.md },
  centered: { textAlign: "center" },
  waiting: { alignItems: "center", gap: space.md, paddingVertical: space.md },
  check: { fontVariant: ["tabular-nums"], letterSpacing: 4 },
});
