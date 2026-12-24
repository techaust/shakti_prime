import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { ExpensesScreen } from '../src/screens/expenses-screen';

export default function ExpensesRoute() {
  const router = useRouter();
  const { claim } = useLocalSearchParams<{ claim?: string }>();
  return (
    <ExpensesScreen
      shown={useIsFocused()}
      toOpen={claim}
      onOpened={() => {
        router.setParams({ claim: undefined });
      }}
      onChoose={() => {
        router.navigate('/conflicts');
      }}
    />
  );
}
