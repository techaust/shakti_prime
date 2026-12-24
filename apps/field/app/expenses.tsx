import { useIsFocused, useRouter } from 'expo-router';
import { ExpensesScreen } from '../src/screens/expenses-screen';

export default function ExpensesRoute() {
  const router = useRouter();
  return (
    <ExpensesScreen
      shown={useIsFocused()}
      onChoose={() => {
        router.navigate('/conflicts');
      }}
    />
  );
}
