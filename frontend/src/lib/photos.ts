// Student photos used across the site. Free stock photos from Pexels (Pexels License:
// free for commercial use, attribution not required — credited anyway in
// public/images/students/CREDITS.md). They are decorative: never pair them with names,
// quotes or claims that the people pictured use or endorse EduStream.
//
// Each photo is pre-compressed WebP (640px ≈ 13–46 KB; 1200px only for large screens).

export interface PhotoInfo {
  /** Path without the "-<width>.webp" suffix. */
  base: string;
  widths: number[];
  /** Intrinsic size of the smallest variant (reserves space, avoids layout shift). */
  width: number;
  height: number;
  alt: string;
  credit: { photographer: string; url: string };
}

const dir = "/images/students";

export const photos = {
  studentPhone: {
    base: `${dir}/student-phone`,
    widths: [640, 1200],
    width: 640,
    height: 640,
    alt: "A student smiling at his phone on a park bench",
    credit: { photographer: "Keira Burton", url: "https://www.pexels.com/photo/young-black-man-smiling-while-using-smartphone-in-city-park-6146927/" },
  },
  studentEarphones: {
    base: `${dir}/student-earphones`,
    widths: [640, 1200],
    width: 640,
    height: 427,
    alt: "A student with earphones looking at her phone",
    credit: { photographer: "Charlotte May", url: "https://www.pexels.com/photo/black-woman-surfing-internet-on-smartphone-in-park-5965928/" },
  },
  studentLaptop: {
    base: `${dir}/student-laptop`,
    widths: [640, 1200],
    width: 640,
    height: 427,
    alt: "A student studying on the grass with a laptop and a notebook",
    credit: { photographer: "Charlotte May", url: "https://www.pexels.com/photo/ethnic-student-with-laptop-on-lawn-5965650/" },
  },
  studentsGroup: {
    base: `${dir}/students-group`,
    widths: [640, 1200],
    width: 640,
    height: 427,
    alt: "Two students working through a lesson together on a laptop",
    credit: {
      photographer: "Kampus Production",
      url: "https://www.pexels.com/photo/attentive-young-black-groupmates-using-laptop-while-preparing-for-exams-with-anonymous-teacher-5940713/",
    },
  },
  teacher: {
    base: `${dir}/teacher`,
    widths: [640],
    width: 640,
    height: 800,
    alt: "A smiling teacher standing by a whiteboard",
    credit: { photographer: "Katerina Holmes", url: "https://www.pexels.com/photo/proud-happy-black-teacher-near-whiteboard-in-classroom-5905752/" },
  },
  studentGrass: {
    base: `${dir}/student-grass`,
    widths: [640, 1200],
    width: 640,
    height: 830,
    alt: "A student sitting on the grass, reading on her phone",
    credit: {
      photographer: "Zen Chung",
      url: "https://www.pexels.com/photo/smiling-african-american-young-woman-sitting-on-grass-and-using-smartphone-5538608/",
    },
  },
  heroStudent: {
    base: `${dir}/hero-student`,
    widths: [480, 800],
    width: 480,
    height: 600,
    alt: "A student smiling at her phone",
    credit: {
      photographer: "Zen Chung",
      url: "https://www.pexels.com/photo/smiling-african-american-young-woman-sitting-on-grass-and-using-smartphone-5538608/",
    },
  },
  avatar: {
    base: `${dir}/avatar-student`,
    widths: [160, 320],
    width: 160,
    height: 160,
    alt: "",
    credit: { photographer: "Charlotte May", url: "https://www.pexels.com/photo/black-woman-surfing-internet-on-smartphone-in-park-5965928/" },
  },
} satisfies Record<string, PhotoInfo>;

export type PhotoName = keyof typeof photos;
