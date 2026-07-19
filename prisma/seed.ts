import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import {
    hashPassword,
} from '../src/modules/auth/password.service.js';

import {
    EventFormat,
    EventStatus,
    EventVisibility,
    PricingType,
    PrismaClient,
    UserRole,
    UserStatus,
} from '../src/generated/prisma/client.js';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to seed the database');
}

const seedDemoPassword =
    process.env.SEED_DEMO_PASSWORD;

if (!seedDemoPassword) {
    throw new Error(
        'SEED_DEMO_PASSWORD is required to seed demo users',
    );
}

const adapter = new PrismaPg({
    connectionString: databaseUrl,
});

const prisma = new PrismaClient({
    adapter,
});

function addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setUTCDate(result.getUTCDate() + days);

    return result;
}

function setUtcTime(
    date: Date,
    hours: number,
    minutes = 0,
): Date {
    const result = new Date(date);
    result.setUTCHours(hours, minutes, 0, 0);

    return result;
}

async function seedUsers() {
    const passwordHash =
        await hashPassword(
            seedDemoPassword as any,
        );

    const admin = await prisma.user.upsert({
        where: {
            email: 'admin@planora.dev',
        },

        update: {
            passwordHash,
            role: UserRole.ADMIN,
            status: UserStatus.ACTIVE,
            emailVerifiedAt: new Date(),
            profile: {
                upsert: {
                    create: {
                        username: 'planora-admin',
                        displayName: 'Planora Administrator',
                        bio: 'Platform administrator responsible for event safety and moderation.',
                        city: 'Dhaka',
                        countryCode: 'BD',
                    },

                    update: {
                        displayName: 'Planora Administrator',
                        city: 'Dhaka',
                        countryCode: 'BD',
                    },
                },
            },

            notificationPreference: {
                upsert: {
                    create: {},
                    update: {},
                },
            },
        },

        create: {
            email: 'admin@planora.dev',
            passwordHash,
            role: UserRole.ADMIN,
            status: UserStatus.ACTIVE,
            emailVerifiedAt: new Date(),
            profile: {
                create: {
                    username: 'planora-admin',
                    displayName: 'Planora Administrator',
                    bio: 'Platform administrator responsible for event safety and moderation.',
                    city: 'Dhaka',
                    countryCode: 'BD',
                },
            },

            notificationPreference: {
                create: {},
            },
        },
    });

    const organizer = await prisma.user.upsert({
        where: {
            email: 'organizer@planora.dev',
        },

        update: {
            passwordHash,
            role: UserRole.USER,
            status: UserStatus.ACTIVE,

            profile: {
                upsert: {
                    create: {
                        username: 'nadia-rahman',
                        displayName: 'Nadia Rahman',
                        bio: 'Community organizer creating practical technology and career events.',
                        city: 'Dhaka',
                        countryCode: 'BD',
                    },

                    update: {
                        displayName: 'Nadia Rahman',
                        bio: 'Community organizer creating practical technology and career events.',
                        city: 'Dhaka',
                        countryCode: 'BD',
                    },
                },
            },

            notificationPreference: {
                upsert: {
                    create: {},
                    update: {},
                },
            },
        },

        create: {
            email: 'organizer@planora.dev',
            passwordHash,
            role: UserRole.USER,
            status: UserStatus.ACTIVE,

            profile: {
                create: {
                    username: 'nadia-rahman',
                    displayName: 'Nadia Rahman',
                    bio: 'Community organizer creating practical technology and career events.',
                    city: 'Dhaka',
                    countryCode: 'BD',
                },
            },

            notificationPreference: {
                create: {},
            },
        },
    });

    const attendee = await prisma.user.upsert({
        where: {
            email: 'attendee@planora.dev',
        },

        update: {
            passwordHash,
            role: UserRole.USER,
            status: UserStatus.ACTIVE,

            profile: {
                upsert: {
                    create: {
                        username: 'arif-hasan',
                        displayName: 'Arif Hasan',
                        bio: 'Software developer interested in professional communities and workshops.',
                        city: 'Dhaka',
                        countryCode: 'BD',
                    },

                    update: {
                        displayName: 'Arif Hasan',
                        city: 'Dhaka',
                        countryCode: 'BD',
                    },
                },
            },

            notificationPreference: {
                upsert: {
                    create: {},
                    update: {},
                },
            },
        },

        create: {
            email: 'attendee@planora.dev',
            passwordHash,
            role: UserRole.USER,
            status: UserStatus.ACTIVE,

            profile: {
                create: {
                    username: 'arif-hasan',
                    displayName: 'Arif Hasan',
                    bio: 'Software developer interested in professional communities and workshops.',
                    city: 'Dhaka',
                    countryCode: 'BD',
                },
            },

            notificationPreference: {
                create: {},
            },
        },
    });

    return {
        admin,
        organizer,
        attendee,
    };
}

async function seedCategories(adminId: string) {
    const categoryData = [
        {
            name: 'Technology',
            slug: 'technology',
            description:
                'Software, engineering, product development, and emerging technology.',
            icon: 'laptop',
        },
        {
            name: 'Business',
            slug: 'business',
            description:
                'Entrepreneurship, leadership, operations, and professional networking.',
            icon: 'briefcase-business',
        },
        {
            name: 'Education',
            slug: 'education',
            description:
                'Workshops, academic events, training programmes, and skill development.',
            icon: 'graduation-cap',
        },
        {
            name: 'Community',
            slug: 'community',
            description:
                'Local initiatives, volunteering, social impact, and community gatherings.',
            icon: 'users',
        },
        {
            name: 'Arts and Culture',
            slug: 'arts-culture',
            description:
                'Creative practice, visual arts, music, literature, and cultural programmes.',
            icon: 'palette',
        },
    ] as const;

    const categories = await Promise.all(
        categoryData.map((category) =>
            prisma.category.upsert({
                where: {
                    slug: category.slug,
                },

                update: {
                    name: category.name,
                    description: category.description,
                    icon: category.icon,
                    isActive: true,
                },

                create: {
                    ...category,
                    isActive: true,
                    createdById: adminId,
                },
            }),
        ),
    );

    return new Map(
        categories.map((category) => [
            category.slug,
            category,
        ]),
    );
}

async function seedEvents(
    organizerId: string,
    categories: Awaited<ReturnType<typeof seedCategories>>,
): Promise<void> {
    const now = new Date();

    const technologyCategory = categories.get('technology');
    const businessCategory = categories.get('business');
    const educationCategory = categories.get('education');
    const communityCategory = categories.get('community');

    if (
        !technologyCategory ||
        !businessCategory ||
        !educationCategory ||
        !communityCategory
    ) {
        throw new Error('Required event categories were not created');
    }

    const meetupStart = setUtcTime(addDays(now, 14), 12);
    const workshopStart = setUtcTime(addDays(now, 21), 4);
    const pitchStart = setUtcTime(addDays(now, 28), 11);
    const roundtableStart = setUtcTime(addDays(now, 35), 10);

    const events = [
        {
            slug: 'dhaka-product-builders-meetup',
            title: 'Dhaka Product Builders Meetup',
            summary:
                'An evening for developers, designers, and product professionals building technology products in Bangladesh.',
            description:
                'The Dhaka Product Builders Meetup brings together practitioners working across software engineering, product design, analytics, and product management. The programme includes short technical talks, structured networking, and a practical discussion about moving products from validation to reliable production delivery.',
            categoryId: technologyCategory.id,
            status: EventStatus.PUBLISHED,
            visibility: EventVisibility.PUBLIC,
            format: EventFormat.IN_PERSON,
            pricingType: PricingType.FREE,
            fee: 0,
            capacity: 120,
            approvalRequired: false,
            waitlistEnabled: true,
            startAt: meetupStart,
            endAt: setUtcTime(addDays(now, 14), 15),
            registrationClosesAt: setUtcTime(addDays(now, 13), 18),
            locationLabel: 'Dhanmondi, Dhaka',
            city: 'Dhaka',
            countryCode: 'BD',
            isFeatured: true,
            featuredAt: now,
            publishedAt: now,
            accessDetail: {
                exactVenueAddress:
                    'Dhanmondi Community Centre, Road 9A, Dhanmondi, Dhaka',
                accessInstructions:
                    'Approved participants should present their Planora QR ticket at the registration desk.',
            },
        },
        {
            slug: 'production-ready-node-api-workshop',
            title: 'Production-Ready Node.js API Workshop',
            summary:
                'A hands-on workshop covering API architecture, PostgreSQL transactions, testing, observability, and deployment.',
            description:
                'This workshop is designed for developers who have built basic APIs and want to learn how production systems are structured. Participants will work through modular architecture, validation, transaction boundaries, idempotency, structured logging, integration testing, containerization, and deployment practices.',
            categoryId: educationCategory.id,
            status: EventStatus.PUBLISHED,
            visibility: EventVisibility.PUBLIC,
            format: EventFormat.HYBRID,
            pricingType: PricingType.PAID,
            fee: 850,
            capacity: 60,
            approvalRequired: false,
            waitlistEnabled: true,
            startAt: workshopStart,
            endAt: setUtcTime(addDays(now, 21), 10),
            registrationClosesAt: setUtcTime(addDays(now, 20), 18),
            locationLabel: 'Banani, Dhaka and online',
            city: 'Dhaka',
            countryCode: 'BD',
            publishedAt: now,
            accessDetail: {
                exactVenueAddress:
                    'Technology Learning Hub, Road 11, Banani, Dhaka',
                meetingUrl: 'https://meet.google.com/',
                accessInstructions:
                    'The final meeting link and workshop resources will become visible after registration approval.',
            },
        },
        {
            slug: 'campus-innovation-pitch-night',
            title: 'Campus Innovation Pitch Night',
            summary:
                'A private pitching event connecting student founders with mentors and early-stage product professionals.',
            description:
                'Selected student teams will present practical solutions to education, mobility, sustainability, and community problems. Each team will receive structured feedback from invited mentors, followed by a networking session focused on validation and responsible product development.',
            categoryId: communityCategory.id,
            status: EventStatus.PUBLISHED,
            visibility: EventVisibility.PRIVATE,
            format: EventFormat.IN_PERSON,
            pricingType: PricingType.FREE,
            fee: 0,
            capacity: 80,
            approvalRequired: true,
            waitlistEnabled: true,
            startAt: pitchStart,
            endAt: setUtcTime(addDays(now, 28), 15),
            registrationClosesAt: setUtcTime(addDays(now, 25), 18),
            locationLabel: 'Bashundhara, Dhaka',
            city: 'Dhaka',
            countryCode: 'BD',
            publishedAt: now,
            accessDetail: {
                exactVenueAddress:
                    'Innovation Auditorium, Bashundhara Residential Area, Dhaka',
                accessInstructions:
                    'Venue entrance instructions will be available to approved participants only.',
            },
        },
        {
            slug: 'technology-leadership-roundtable',
            title: 'Technology Leadership Roundtable',
            summary:
                'A private discussion for engineering and product leaders managing growing technology teams.',
            description:
                'This facilitated roundtable examines engineering quality, hiring, delivery pressure, technical debt, and communication between product and engineering teams. Attendance is intentionally limited to preserve candid discussion and meaningful peer exchange.',
            categoryId: businessCategory.id,
            status: EventStatus.PUBLISHED,
            visibility: EventVisibility.PRIVATE,
            format: EventFormat.IN_PERSON,
            pricingType: PricingType.PAID,
            fee: 1200,
            capacity: 30,
            approvalRequired: true,
            waitlistEnabled: true,
            startAt: roundtableStart,
            endAt: setUtcTime(addDays(now, 35), 13),
            registrationClosesAt: setUtcTime(addDays(now, 32), 18),
            locationLabel: 'Gulshan, Dhaka',
            city: 'Dhaka',
            countryCode: 'BD',
            publishedAt: now,
            accessDetail: {
                exactVenueAddress:
                    'Professional Collaboration Centre, Gulshan 1, Dhaka',
                accessInstructions:
                    'Exact floor and room details will be shown after payment validation and organizer approval.',
            },
        },
    ] as const;

    for (const event of events) {
        const {
            accessDetail,
            ...eventData
        } = event;

        await prisma.event.upsert({
            where: {
                slug: event.slug,
            },

            update: {
                ...eventData,
                organizerId,

                accessDetail: {
                    upsert: {
                        create: accessDetail,
                        update: accessDetail,
                    },
                },
            },

            create: {
                ...eventData,
                organizerId,

                accessDetail: {
                    create: accessDetail,
                },
            },
        });
    }
}

async function main(): Promise<void> {
    const users = await seedUsers();

    const categories = await seedCategories(users.admin.id);

    await seedEvents(
        users.organizer.id,
        categories,
    );
}

main()
    .then(async () => {
        await prisma.$disconnect();
    })
    .catch(async (error: unknown) => {
        process.stderr.write(
            `Database seeding failed: ${error instanceof Error
                ? error.stack ?? error.message
                : String(error)
            }\n`,
        );

        await prisma.$disconnect();
        process.exit(1);
    });