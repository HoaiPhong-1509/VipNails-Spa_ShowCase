import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';

@Injectable()
export class ServicesService {
  constructor(private prisma: PrismaService) {}

  async getCategories() {
    return this.prisma.serviceCategory.findMany({
      orderBy: { orderIndex: 'asc' },
    });
  }

  async createCategory(dto: CreateCategoryDto) {
    return this.prisma.serviceCategory.create({ data: dto });
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    try {
      return await this.prisma.serviceCategory.update({
        where: { id },
        data: dto,
      });
    } catch {
      throw new NotFoundException('Category not found');
    }
  }

  async deleteCategory(id: string) {
    try {
      return await this.prisma.serviceCategory.delete({
        where: { id },
      });
    } catch {
      throw new NotFoundException('Category not found');
    }
  }

  async getServices() {
    return this.prisma.service.findMany({
      orderBy: [{ category: { orderIndex: 'asc' } }, { orderIndex: 'asc' }],
      include: { category: true },
    });
  }

  async createService(dto: CreateServiceDto) {
    const category = await this.prisma.serviceCategory.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) throw new NotFoundException('Category not found');
    return this.prisma.service.create({ data: dto });
  }

  async updateService(id: string, dto: UpdateServiceDto) {
    if (dto.categoryId) {
      const category = await this.prisma.serviceCategory.findUnique({
        where: { id: dto.categoryId },
      });
      if (!category) throw new NotFoundException('Category not found');
    }
    try {
      return await this.prisma.service.update({
        where: { id },
        data: dto,
      });
    } catch {
      throw new NotFoundException('Service not found');
    }
  }

  async deleteService(id: string) {
    try {
      return await this.prisma.service.delete({
        where: { id },
      });
    } catch {
      throw new NotFoundException('Service not found');
    }
  }
}
