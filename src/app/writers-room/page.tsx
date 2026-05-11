import { Suspense } from "react";
import { WritersRoomInterface } from "@/components/writers-room";

export default function WritersRoomPage() {
  return (
    <main>
      <Suspense>
        <WritersRoomInterface />
      </Suspense>
    </main>
  );
}
