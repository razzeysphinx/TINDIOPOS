import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NeonAccountCheckForm } from "@/features/auth/neon-account-check-form";

export const metadata = { title: "Verify Neon account" };

export default function NeonAccountCheckPage() {
  return (
    <Card className="border-border/80 shadow-sm">
      <CardHeader className="space-y-2">
        <p className="text-sm font-semibold text-primary">Migration certification</p>
        <CardTitle className="text-3xl tracking-[-0.035em]">Verify your Neon account</CardTitle>
        <p className="text-sm leading-6 text-muted-foreground">
          Enter the password you just created. TINDIO verifies the account mapping and employee access, then immediately revokes this canary session.
        </p>
      </CardHeader>
      <CardContent><NeonAccountCheckForm /></CardContent>
    </Card>
  );
}
