import './globals.css';

export const metadata = {
  title: '우리 모임 간식 신청소 🍪',
  description: '카카오톡 단톡방 회원을 위한 간식 신청 달력',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
