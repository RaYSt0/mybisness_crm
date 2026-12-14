export interface AuthUser {
  id: number;
  full_name: string;
  email: string;
  created_at: string;
  must_change_password?: boolean;
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface RegistrationData extends AuthCredentials {
  full_name: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: AuthUser;
}
