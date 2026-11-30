export interface SellerAccountStatus {
  email: string;
  active: boolean;
  blocked: boolean;
}

interface ActivationAccess {
  isAdmin: () => Promise<boolean>;
  isSeller: (id: string) => Promise<boolean>;
  getStatus: (id: string) => Promise<SellerAccountStatus>;
  confirmEmail: (id: string) => Promise<void>;
}

export async function sellerAccountAction(access: ActivationAccess, id: string, activate: boolean): Promise<SellerAccountStatus> {
  if (!(await access.isAdmin())) throw new Error('Only admins can activate seller accounts.');
  if (!(await access.isSeller(id))) throw new Error('This action is only available for seller accounts.');
  const status = await access.getStatus(id);
  if (!activate || status.active) return status;
  if (status.blocked) throw new Error('This account is blocked. Email activation cannot remove an account block.');
  if (!status.email) throw new Error('This account has no email address.');
  await access.confirmEmail(id);
  const updated = await access.getStatus(id);
  if (!updated.active) throw new Error('Activation could not be confirmed. Please try again.');
  return updated;
}