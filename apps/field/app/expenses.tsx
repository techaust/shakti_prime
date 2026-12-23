import { useIsFocused } from 'expo-router';
import { ExpensesScreen } from '../src/screens/expenses-screen';

export default function ExpensesRoute() {
  return <ExpensesScreen shown={useIsFocused()} />;
}
