"use client";

import { LoadError } from "../components/States";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <LoadError title="Couldn't load this page" detail={error.message || error.digest} retry={reset} />;
}
