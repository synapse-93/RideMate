export interface ProfileUser {
  id: string;
  email: string;
  username: string | null;
  fullName: string;
  collegeIdNumber: string | null;
  gender: "MALE" | "FEMALE" | "OTHER";
  role: "STUDENT" | "ADMIN";
  emailVerified: boolean;
  rvceVerified: boolean;
  idCardUrl: string | null;
  idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  vehicleType: "TWO_WHEELER" | "CAR" | "NONE";
  vehicleModel: string | null;
  vehiclePlate: string | null;
  showPhonePrivacy: boolean;
  phone: string | null;
  avgRating: number;
  totalRatings: number;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
}

export interface TrustedContactItem {
  id: string;
  relationLabel: string;
  status: "ACTIVE" | "PENDING";
  contactUser: {
    id: string;
    username: string | null;
    fullName: string;
    idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  };
}

export interface ReverseTrustedItem {
  id: string;
  relationLabel: string;
  user: {
    id: string;
    username: string | null;
    fullName: string;
    idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  };
}

export interface SearchStudentResult {
  id: string;
  username: string | null;
  fullName: string;
  idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
}
