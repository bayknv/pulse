import SWRegister from '@/components/SWRegister';
import TabBar from '@/components/TabBar';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <TabBar />
      <SWRegister />
    </>
  );
}
