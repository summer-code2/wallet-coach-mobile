import { Alert, Platform } from 'react-native';

/**
 * "정말 지울까요?", on every platform the app runs on.
 *
 * react-native-web ships `Alert.alert` as an empty function, so on the web a delete button that
 * asked first did nothing at all — no dialog, no deletion, no error. The browser's own confirm
 * is plain, but it asks the question and it answers.
 */
export function confirmDestructive(title: string, message: string, onConfirm: () => void, action = '지우기'): void {
  if (Platform.OS === 'web') {
    if (window.confirm(title + '\n\n' + message)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: '취소', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}
