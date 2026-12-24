import { useIsFocused } from 'expo-router';
import { CheckInScreen } from '../src/screens/check-in-screen';

export default function CheckInRoute() {
  return <CheckInScreen shown={useIsFocused()} />;
}
