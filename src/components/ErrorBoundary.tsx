import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { colors, font, radius } from "../theme";

interface State {
  failed: boolean;
}

// Last line of defence for render-time errors. Without it, one bad value in any
// component unmounts the whole tree and Android shows a blank or closed app.
// Deliberately uses only core RN and theme tokens (no context, no navigation) so
// the fallback itself cannot fail for the same reason.
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: unknown) {
    console.error("[ErrorBoundary]", error, info);
  }

  private retry = () => this.setState({ failed: false });

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.message}>Your limits are still active. Try again to reload this screen.</Text>
        <TouchableOpacity style={styles.btn} onPress={this.retry} activeOpacity={0.85}>
          <Text style={styles.btnText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: colors.bg },
  title: { fontFamily: font.medium, fontSize: 20, lineHeight: 26, color: colors.text, marginBottom: 8 },
  message: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary, textAlign: "center", marginBottom: 24 },
  btn: { height: 44, paddingHorizontal: 24, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: font.medium, fontSize: 15, color: colors.onAccent },
});
